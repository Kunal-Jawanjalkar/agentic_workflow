import { apiRequest } from '@/lib/api'

export type KnowledgeDocumentRecord = {
  id: string
  knowledge_base_id: string
  title: string
  source_type: 'text' | 'url'
  source_uri: string | null
  status: 'indexing' | 'ready' | 'failed'
  error: string | null
  chunk_count: number
  created_at: string
}

export type KnowledgeBaseRecord = {
  id: string
  name: string
  description: string | null
  credential_label: string
  embedding_model: string
  document_count?: number
  chunk_count?: number
  documents?: KnowledgeDocumentRecord[]
  created_at: string
  updated_at: string
}

export type KnowledgeSearchHit = {
  knowledge_base_id: string
  document_id: string
  document_title: string
  chunk_index: number
  content: string
  score: number
}

export const knowledgeQueryKeys = {
  list: ['knowledge-bases', 'list'] as const,
  detail: (kbId: string) => ['knowledge-bases', kbId] as const,
}

export function listKnowledgeBases(): Promise<KnowledgeBaseRecord[]> {
  return apiRequest<{ knowledge_bases: KnowledgeBaseRecord[] }>('/api/v1/knowledge-bases').then(
    (res) => res.knowledge_bases,
  )
}

export function fetchKnowledgeBase(kbId: string): Promise<KnowledgeBaseRecord> {
  return apiRequest<KnowledgeBaseRecord>(`/api/v1/knowledge-bases/${kbId}`)
}

export function createKnowledgeBase(input: {
  name: string
  description?: string
  credential_label: string
  embedding_model?: string
}): Promise<KnowledgeBaseRecord> {
  return apiRequest<KnowledgeBaseRecord>('/api/v1/knowledge-bases', {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export function deleteKnowledgeBase(kbId: string): Promise<void> {
  return apiRequest<void>(`/api/v1/knowledge-bases/${kbId}`, {
    method: 'DELETE',
  })
}

export function ingestKnowledgeDocument(
  kbId: string,
  input: {
    title: string
    source_type: 'text' | 'url'
    content?: string
    url?: string
  },
): Promise<KnowledgeDocumentRecord> {
  return apiRequest<KnowledgeDocumentRecord>(`/api/v1/knowledge-bases/${kbId}/documents`, {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export function deleteKnowledgeDocument(kbId: string, docId: string): Promise<void> {
  return apiRequest<void>(`/api/v1/knowledge-bases/${kbId}/documents/${docId}`, {
    method: 'DELETE',
  })
}

export function searchKnowledgeBase(
  kbId: string,
  query: string,
  topK = 4,
): Promise<KnowledgeSearchHit[]> {
  return apiRequest<{ hits: KnowledgeSearchHit[] }>(`/api/v1/knowledge-bases/${kbId}/search`, {
    method: 'POST',
    body: JSON.stringify({ query, top_k: topK }),
  }).then((res) => res.hits)
}
