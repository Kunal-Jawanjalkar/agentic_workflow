import { InjectQueue } from '@nestjs/bullmq'
import { HttpStatus, Injectable } from '@nestjs/common'
import { Queue } from 'bullmq'

import { HttpDetailException } from '../common/http-detail.exception'
import { validatePublicHttpUrl } from '../common/public-http'
import { CredentialsService } from '../credentials/credentials.service'
import { Prisma } from '../generated/prisma/client'
import { extractApiKey } from '../nodes/llm-shared'
import { PrismaService } from '../prisma/prisma.service'

import {
  cosineSimilarity,
  createEmbeddingsClient,
  defaultEmbeddingModelForProvider,
} from './embeddings.helper'
import {
  INDEX_DOCUMENT_JOB,
  IndexDocumentJobPayload,
  KNOWLEDGE_INDEXING_QUEUE,
} from './knowledge.constants'
import { CreateKnowledgeBaseDto, IngestDocumentDto } from './knowledge.dto'

export interface KnowledgeSearchHit {
  knowledge_base_id: string
  document_id: string
  document_title: string
  chunk_index: number
  content: string
  score: number
}

@Injectable()
export class KnowledgeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly credentialsService: CredentialsService,
    @InjectQueue(KNOWLEDGE_INDEXING_QUEUE)
    private readonly indexingQueue: Queue<IndexDocumentJobPayload>,
  ) {}

  async listForOwner(ownerId: string) {
    const kbs = await this.prisma.knowledgeBase.findMany({
      where: { owner_id: ownerId },
      orderBy: { created_at: 'desc' },
      include: {
        _count: { select: { documents: true, chunks: true } },
      },
    })

    return {
      knowledge_bases: kbs.map((kb) => ({
        ...this.serializeKb(kb),
        document_count: kb._count.documents,
        chunk_count: kb._count.chunks,
      })),
    }
  }

  async getForOwner(ownerId: string, kbId: string) {
    const kb = await this.prisma.knowledgeBase.findFirst({
      where: { id: kbId, owner_id: ownerId },
      include: {
        documents: { orderBy: { created_at: 'desc' } },
      },
    })
    if (!kb) {
      throw new HttpDetailException(HttpStatus.NOT_FOUND, 'Knowledge base not found')
    }

    return {
      ...this.serializeKb(kb),
      documents: kb.documents.map((doc) => ({
        id: doc.id,
        knowledge_base_id: doc.knowledge_base_id,
        title: doc.title,
        source_type: doc.source_type,
        source_uri: doc.source_uri,
        status: doc.status,
        error: doc.error,
        chunk_count: doc.chunk_count,
        created_at: doc.created_at.toISOString(),
      })),
    }
  }

  async createForOwner(ownerId: string, body: CreateKnowledgeBaseDto) {
    const cred = await this.credentialsService.getSecretWithProviderForOwner(
      ownerId,
      body.credential_label.trim(),
    )
    const embeddingModel =
      body.embedding_model?.trim() || defaultEmbeddingModelForProvider(cred.provider)

    // Verify provider supports embeddings up front.
    const apiKey = extractApiKey(cred.secret)
    createEmbeddingsClient(cred.provider, embeddingModel, apiKey)

    try {
      const created = await this.prisma.knowledgeBase.create({
        data: {
          owner_id: ownerId,
          name: body.name.trim(),
          description: body.description?.trim() || null,
          credential_label: cred.name,
          embedding_model: embeddingModel,
        },
      })
      return {
        ...this.serializeKb(created),
        document_count: 0,
        chunk_count: 0,
      }
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new HttpDetailException(
          HttpStatus.CONFLICT,
          'A knowledge base with this name already exists',
        )
      }
      throw error
    }
  }

  async deleteForOwner(ownerId: string, kbId: string): Promise<void> {
    const deleted = await this.prisma.knowledgeBase.deleteMany({
      where: { id: kbId, owner_id: ownerId },
    })
    if (deleted.count === 0) {
      throw new HttpDetailException(HttpStatus.NOT_FOUND, 'Knowledge base not found')
    }
  }

  async ingestDocument(ownerId: string, kbId: string, body: IngestDocumentDto) {
    const kb = await this.prisma.knowledgeBase.findFirst({
      where: { id: kbId, owner_id: ownerId },
    })
    if (!kb) {
      throw new HttpDetailException(HttpStatus.NOT_FOUND, 'Knowledge base not found')
    }

    const sourceType = body.source_type ?? 'text'
    let content = body.content?.trim() ?? ''
    let sourceUri: string | null = null

    if (sourceType === 'url') {
      if (!body.url?.trim()) {
        throw new HttpDetailException(HttpStatus.BAD_REQUEST, 'URL is required for url source')
      }
      try {
        sourceUri = validatePublicHttpUrl(body.url.trim()).toString()
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Invalid URL'
        throw new HttpDetailException(HttpStatus.BAD_REQUEST, message)
      }
    } else if (!content) {
      throw new HttpDetailException(HttpStatus.BAD_REQUEST, 'Document content cannot be empty')
    }

    const doc = await this.prisma.knowledgeDocument.create({
      data: {
        knowledge_base_id: kb.id,
        title: body.title.trim(),
        source_type: sourceType,
        source_uri: sourceUri,
        content,
        status: 'indexing',
      },
    })

    await this.indexingQueue.add(
      INDEX_DOCUMENT_JOB,
      {
        ownerId,
        knowledgeBaseId: kb.id,
        documentId: doc.id,
      },
      {
        jobId: `index__${doc.id}`,
        attempts: 3,
        backoff: { type: 'exponential', delay: 2000 },
        removeOnComplete: 500,
        removeOnFail: 500,
      },
    )

    return {
      id: doc.id,
      knowledge_base_id: doc.knowledge_base_id,
      title: doc.title,
      source_type: doc.source_type,
      source_uri: doc.source_uri,
      status: doc.status,
      error: doc.error,
      chunk_count: doc.chunk_count,
      created_at: doc.created_at.toISOString(),
    }
  }

  async deleteDocument(ownerId: string, kbId: string, docId: string): Promise<void> {
    const kb = await this.prisma.knowledgeBase.findFirst({
      where: { id: kbId, owner_id: ownerId },
    })
    if (!kb) {
      throw new HttpDetailException(HttpStatus.NOT_FOUND, 'Knowledge base not found')
    }

    const deleted = await this.prisma.knowledgeDocument.deleteMany({
      where: { id: docId, knowledge_base_id: kb.id },
    })
    if (deleted.count === 0) {
      throw new HttpDetailException(HttpStatus.NOT_FOUND, 'Document not found')
    }
  }

  async searchKnowledgeBases(
    ownerId: string,
    knowledgeBaseIds: string[],
    query: string,
    topK = 4,
  ): Promise<KnowledgeSearchHit[]> {
    if (knowledgeBaseIds.length === 0 || !query.trim()) {
      return []
    }

    const kbs = await this.prisma.knowledgeBase.findMany({
      where: {
        owner_id: ownerId,
        id: { in: knowledgeBaseIds },
      },
    })
    if (kbs.length === 0) {
      return []
    }

    const chunks = await this.prisma.knowledgeChunk.findMany({
      where: {
        knowledge_base_id: { in: kbs.map((kb) => kb.id) },
      },
      include: {
        document: { select: { title: true } },
      },
    })
    if (chunks.length === 0) {
      return []
    }

    // Group query embeddings by (credential_label, embedding_model) so we embed once per config.
    const queryVectorByKbId = new Map<string, number[]>()
    const embeddingCache = new Map<string, number[]>()

    for (const kb of kbs) {
      const cacheKey = `${kb.credential_label}::${kb.embedding_model}`
      let vector = embeddingCache.get(cacheKey)
      if (!vector) {
        const cred = await this.credentialsService.getSecretWithProviderForOwner(
          ownerId,
          kb.credential_label,
        )
        const client = createEmbeddingsClient(
          cred.provider,
          kb.embedding_model,
          extractApiKey(cred.secret),
        )
        vector = await client.embedQuery(query.trim())
        embeddingCache.set(cacheKey, vector)
      }
      queryVectorByKbId.set(kb.id, vector)
    }

    const scored: KnowledgeSearchHit[] = chunks
      .map((chunk) => {
        const qVec = queryVectorByKbId.get(chunk.knowledge_base_id)
        const score = qVec ? cosineSimilarity(qVec, chunk.embedding) : 0
        return {
          knowledge_base_id: chunk.knowledge_base_id,
          document_id: chunk.document_id,
          document_title: chunk.document.title,
          chunk_index: chunk.chunk_index,
          content: chunk.content,
          score,
        }
      })
      .sort((a, b) => b.score - a.score)

    return scored.slice(0, Math.max(1, Math.min(20, topK)))
  }

  private serializeKb(kb: {
    id: string
    name: string
    description: string | null
    credential_label: string
    embedding_model: string
    created_at: Date
    updated_at: Date
  }) {
    return {
      id: kb.id,
      name: kb.name,
      description: kb.description,
      credential_label: kb.credential_label,
      embedding_model: kb.embedding_model,
      created_at: kb.created_at.toISOString(),
      updated_at: kb.updated_at.toISOString(),
    }
  }
}
