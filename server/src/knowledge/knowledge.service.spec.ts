import { Queue } from 'bullmq'

import { HttpDetailException } from '../common/http-detail.exception'
import { CredentialsService } from '../credentials/credentials.service'
import { PrismaService } from '../prisma/prisma.service'

import * as embeddingsHelper from './embeddings.helper'
import { INDEX_DOCUMENT_JOB, IndexDocumentJobPayload } from './knowledge.constants'
import { KnowledgeService } from './knowledge.service'

jest.mock('./embeddings.helper', () => {
  const actual = jest.requireActual<typeof import('./embeddings.helper')>('./embeddings.helper')
  return {
    ...actual,
    createEmbeddingsClient: jest.fn(),
  }
})

describe('embeddings.helper', () => {
  it('splits text into overlapping chunks', () => {
    const text = 'word '.repeat(260).trim()
    const chunks = embeddingsHelper.splitTextIntoChunks(text, 400, 50)
    expect(chunks.length).toBeGreaterThan(2)
    expect(chunks.every((chunk) => chunk.length <= 400)).toBe(true)
  })

  it('computes cosine similarity accurately', () => {
    expect(embeddingsHelper.cosineSimilarity([1, 0], [1, 0])).toBeCloseTo(1)
    expect(embeddingsHelper.cosineSimilarity([1, 0], [0, 1])).toBeCloseTo(0)
    expect(embeddingsHelper.cosineSimilarity([], [1, 0])).toBe(0)
  })

  it('picks provider-specific default embedding model', () => {
    expect(embeddingsHelper.defaultEmbeddingModelForProvider('openai')).toBe(
      'text-embedding-3-small',
    )
    expect(embeddingsHelper.defaultEmbeddingModelForProvider('google')).toBe(
      'gemini-embedding-001',
    )
  })
})

describe('KnowledgeService', () => {
  const prisma = {
    knowledgeBase: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      deleteMany: jest.fn(),
    },
    knowledgeDocument: {
      create: jest.fn(),
      deleteMany: jest.fn(),
    },
    knowledgeChunk: {
      findMany: jest.fn(),
    },
  }

  const credentialsService = {
    getSecretWithProviderForOwner: jest.fn(),
  }

  const indexingQueue = {
    add: jest.fn(),
  }

  let service: KnowledgeService

  beforeEach(() => {
    jest.clearAllMocks()
    service = new KnowledgeService(
      prisma as unknown as PrismaService,
      credentialsService as unknown as CredentialsService,
      indexingQueue as unknown as Queue<IndexDocumentJobPayload>,
    )
  })

  it('creates a knowledge base using provider default embedding model', async () => {
    const now = new Date('2026-11-28T10:00:00.000Z')
    credentialsService.getSecretWithProviderForOwner.mockResolvedValue({
      id: 'cred-1',
      name: 'Gemini Key',
      provider: 'google',
      secret: { apiKey: 'test-key' },
    })
    jest.mocked(embeddingsHelper.createEmbeddingsClient).mockReturnValue({
      embedQuery: jest.fn(),
      embedDocuments: jest.fn(),
    } as never)
    prisma.knowledgeBase.create.mockResolvedValue({
      id: 'kb-1',
      owner_id: 'user-1',
      name: 'Product Docs',
      description: null,
      credential_label: 'Gemini Key',
      embedding_model: 'gemini-embedding-001',
      created_at: now,
      updated_at: now,
    })

    const created = await service.createForOwner('user-1', {
      name: ' Product Docs ',
      credential_label: 'Gemini Key',
    })

    expect(embeddingsHelper.createEmbeddingsClient).toHaveBeenCalledWith(
      'google',
      'gemini-embedding-001',
      'test-key',
    )
    expect(created).toMatchObject({
      id: 'kb-1',
      name: 'Product Docs',
      embedding_model: 'gemini-embedding-001',
      document_count: 0,
    })
  })

  it('rejects private URLs when ingesting a url document', async () => {
    prisma.knowledgeBase.findFirst.mockResolvedValue({ id: 'kb-1', owner_id: 'user-1' })

    await expect(
      service.ingestDocument('user-1', 'kb-1', {
        title: 'Local',
        source_type: 'url',
        url: 'http://localhost:3000/secret',
      }),
    ).rejects.toThrow(HttpDetailException)
    expect(indexingQueue.add).not.toHaveBeenCalled()
  })

  it('persists text document and queues an indexing job', async () => {
    const now = new Date('2026-11-28T10:00:00.000Z')
    prisma.knowledgeBase.findFirst.mockResolvedValue({ id: 'kb-1', owner_id: 'user-1' })
    prisma.knowledgeDocument.create.mockResolvedValue({
      id: 'doc-1',
      knowledge_base_id: 'kb-1',
      title: 'Refund Policy',
      source_type: 'text',
      source_uri: null,
      content: 'Refunds are issued within 14 days.',
      status: 'indexing',
      error: null,
      chunk_count: 0,
      created_at: now,
    })

    const doc = await service.ingestDocument('user-1', 'kb-1', {
      title: 'Refund Policy',
      source_type: 'text',
      content: 'Refunds are issued within 14 days.',
    })

    expect(doc.status).toBe('indexing')
    expect(indexingQueue.add).toHaveBeenCalledWith(
      INDEX_DOCUMENT_JOB,
      {
        ownerId: 'user-1',
        knowledgeBaseId: 'kb-1',
        documentId: 'doc-1',
      },
      expect.objectContaining({ jobId: 'index__doc-1' }),
    )
  })

  it('ranks chunks by cosine similarity and respects topK', async () => {
    prisma.knowledgeBase.findMany.mockResolvedValue([
      {
        id: 'kb-1',
        owner_id: 'user-1',
        credential_label: 'OpenAI Key',
        embedding_model: 'text-embedding-3-small',
      },
    ])
    prisma.knowledgeChunk.findMany.mockResolvedValue([
      {
        id: 'c1',
        knowledge_base_id: 'kb-1',
        document_id: 'doc-1',
        chunk_index: 0,
        content: 'Shipping takes 5 days.',
        embedding: [0, 1],
        document: { title: 'Shipping FAQ' },
      },
      {
        id: 'c2',
        knowledge_base_id: 'kb-1',
        document_id: 'doc-2',
        chunk_index: 0,
        content: 'Full refund within 14 days.',
        embedding: [1, 0],
        document: { title: 'Refund Policy' },
      },
    ])
    credentialsService.getSecretWithProviderForOwner.mockResolvedValue({
      id: 'cred-1',
      name: 'OpenAI Key',
      provider: 'openai',
      secret: { apiKey: 'sk-test' },
    })
    jest.mocked(embeddingsHelper.createEmbeddingsClient).mockReturnValue({
      embedQuery: jest.fn().mockResolvedValue([1, 0]),
      embedDocuments: jest.fn(),
    } as never)

    const hits = await service.searchKnowledgeBases('user-1', ['kb-1'], 'refund window', 1)

    expect(hits).toHaveLength(1)
    expect(hits[0]).toMatchObject({
      document_title: 'Refund Policy',
      content: 'Full refund within 14 days.',
    })
    expect(hits[0].score).toBeCloseTo(1)
  })
})
