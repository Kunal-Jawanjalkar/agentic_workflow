import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import * as credentialsApi from '@/features/credentials/api'
import * as knowledgeApi from '@/features/knowledge/api'
import { createQueryWrapper } from '@/test/test-utils'

import { KnowledgePage } from './KnowledgePage'

vi.mock('@/features/credentials/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/credentials/api')>()
  return {
    ...actual,
    listCredentials: vi.fn(),
  }
})

vi.mock('@/features/knowledge/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/knowledge/api')>()
  return {
    ...actual,
    listKnowledgeBases: vi.fn(),
    fetchKnowledgeBase: vi.fn(),
    createKnowledgeBase: vi.fn(),
    deleteKnowledgeBase: vi.fn(),
    ingestKnowledgeDocument: vi.fn(),
    deleteKnowledgeDocument: vi.fn(),
    searchKnowledgeBase: vi.fn(),
  }
})

function renderPage() {
  const Wrapper = createQueryWrapper()
  return render(
    <MemoryRouter>
      <Wrapper>
        <KnowledgePage />
      </Wrapper>
    </MemoryRouter>,
  )
}

describe('KnowledgePage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(credentialsApi.listCredentials).mockResolvedValue([
      {
        id: 'cred-1',
        name: 'Gemini Key',
        provider: 'google',
        created_at: '2026-11-28T10:00:00.000Z',
      },
    ])
  })

  it('creates a knowledge base, ingests a text document, and searches retrieval hits', async () => {
    const user = userEvent.setup()
    const createdKb: knowledgeApi.KnowledgeBaseRecord = {
      id: 'kb-1',
      name: 'Support FAQ',
      description: null,
      credential_label: 'Gemini Key',
      embedding_model: 'gemini-embedding-001',
      document_count: 0,
      chunk_count: 0,
      documents: [],
      created_at: '2026-11-28T10:00:00.000Z',
      updated_at: '2026-11-28T10:00:00.000Z',
    }

    vi.mocked(knowledgeApi.listKnowledgeBases)
      .mockResolvedValueOnce([])
      .mockResolvedValue([createdKb])
    vi.mocked(knowledgeApi.createKnowledgeBase).mockResolvedValue(createdKb)
    vi.mocked(knowledgeApi.fetchKnowledgeBase).mockResolvedValue(createdKb)
    vi.mocked(knowledgeApi.ingestKnowledgeDocument).mockResolvedValue({
      id: 'doc-1',
      knowledge_base_id: 'kb-1',
      title: 'Refunds',
      source_type: 'text',
      source_uri: null,
      status: 'indexing',
      error: null,
      chunk_count: 0,
      created_at: '2026-11-28T10:00:00.000Z',
    })
    vi.mocked(knowledgeApi.searchKnowledgeBase).mockResolvedValue([
      {
        knowledge_base_id: 'kb-1',
        document_id: 'doc-1',
        document_title: 'Refunds',
        chunk_index: 0,
        content: '14-day money-back guarantee.',
        score: 0.942,
      },
    ])

    renderPage()

    expect(await screen.findByText('No knowledge bases yet')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /new knowledge base/i }))
    await user.type(screen.getByLabelText('Name'), 'Support FAQ')
    await user.selectOptions(
      screen.getByLabelText('Embedding credential (OpenAI / Google)'),
      'Gemini Key',
    )
    await user.click(screen.getByRole('button', { name: 'Create knowledge base' }))

    expect(knowledgeApi.createKnowledgeBase).toHaveBeenCalledWith({
      name: 'Support FAQ',
      credential_label: 'Gemini Key',
      embedding_model: 'gemini-embedding-001',
    })

    expect(await screen.findByText('Add document to Support FAQ')).toBeInTheDocument()
    await user.type(screen.getByLabelText('Title'), 'Refunds')
    await user.type(screen.getByLabelText('Document content'), '14-day money-back guarantee.')
    await user.click(screen.getByRole('button', { name: 'Index document' }))

    expect(knowledgeApi.ingestKnowledgeDocument).toHaveBeenCalledWith('kb-1', {
      title: 'Refunds',
      source_type: 'text',
      content: '14-day money-back guarantee.',
    })

    await user.type(
      screen.getByPlaceholderText('Ask a question to preview matching chunks…'),
      'refund guarantee',
    )
    await user.click(screen.getByRole('button', { name: 'Search' }))

    expect(knowledgeApi.searchKnowledgeBase).toHaveBeenCalledWith('kb-1', 'refund guarantee', 4)
    expect(await screen.findByText('14-day money-back guarantee.')).toBeInTheDocument()
  })
})
