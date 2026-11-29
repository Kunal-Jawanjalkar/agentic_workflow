import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq'
import { Logger } from '@nestjs/common'
import { Job } from 'bullmq'

import { validatePublicHttpUrl } from '../common/public-http'
import { CredentialsService } from '../credentials/credentials.service'
import { extractApiKey } from '../nodes/llm-shared'
import { PrismaService } from '../prisma/prisma.service'

import { createEmbeddingsClient, splitTextIntoChunks } from './embeddings.helper'
import { IndexDocumentJobPayload, KNOWLEDGE_INDEXING_QUEUE } from './knowledge.constants'

function stripHtmlTags(raw: string): string {
  return raw
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

@Processor(KNOWLEDGE_INDEXING_QUEUE, { concurrency: 4 })
export class KnowledgeIndexingProcessor extends WorkerHost {
  private readonly logger = new Logger(KnowledgeIndexingProcessor.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly credentialsService: CredentialsService,
  ) {
    super()
  }

  async process(job: Job<IndexDocumentJobPayload>): Promise<{ chunkCount: number }> {
    const { ownerId, knowledgeBaseId, documentId } = job.data

    const doc = await this.prisma.knowledgeDocument.findFirst({
      where: { id: documentId, knowledge_base_id: knowledgeBaseId },
      include: { knowledge_base: true },
    })
    if (!doc) {
      throw new Error(`KnowledgeDocument "${documentId}" not found`)
    }

    let text = doc.content
    if (doc.source_type === 'url' && doc.source_uri) {
      const url = validatePublicHttpUrl(doc.source_uri)
      const response = await fetch(url.toString(), { signal: AbortSignal.timeout(15_000) })
      if (!response.ok) {
        throw new Error(`Failed to fetch URL (${response.status})`)
      }
      const rawBody = await response.text()
      const contentType = response.headers.get('content-type') ?? ''
      text = contentType.includes('text/html') ? stripHtmlTags(rawBody) : rawBody
    }

    const chunks = splitTextIntoChunks(text)
    if (chunks.length === 0) {
      throw new Error('Document produced zero text chunks to index')
    }

    const cred = await this.credentialsService.getSecretWithProviderForOwner(
      ownerId,
      doc.knowledge_base.credential_label,
    )
    const embeddingsClient = createEmbeddingsClient(
      cred.provider,
      doc.knowledge_base.embedding_model,
      extractApiKey(cred.secret),
    )

    const vectors = await embeddingsClient.embedDocuments(chunks)
    if (vectors.length !== chunks.length) {
      throw new Error('Embedding count mismatch')
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.knowledgeChunk.deleteMany({ where: { document_id: doc.id } })
      await tx.knowledgeChunk.createMany({
        data: chunks.map((chunkContent, index) => ({
          knowledge_base_id: doc.knowledge_base_id,
          document_id: doc.id,
          chunk_index: index,
          content: chunkContent,
          embedding: vectors[index] ?? [],
        })),
      })
      await tx.knowledgeDocument.update({
        where: { id: doc.id },
        data: {
          content: text,
          status: 'ready',
          error: null,
          chunk_count: chunks.length,
        },
      })
    })

    return { chunkCount: chunks.length }
  }

  @OnWorkerEvent('failed')
  async onFailed(job: Job<IndexDocumentJobPayload> | undefined, error: Error): Promise<void> {
    if (!job) {
      return
    }
    const maxAttempts = job.opts.attempts ?? 1
    if (job.attemptsMade < maxAttempts) {
      return
    }
    this.logger.error(`Indexing document ${job.data.documentId} failed: ${error.message}`)
    try {
      await this.prisma.knowledgeDocument.update({
        where: { id: job.data.documentId },
        data: {
          status: 'failed',
          error: error.message,
        },
      })
    } catch {
      // Ignore if deleted.
    }
  }
}
