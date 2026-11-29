export const KNOWLEDGE_INDEXING_QUEUE = 'knowledge-indexing'
export const INDEX_DOCUMENT_JOB = 'index-document'

export interface IndexDocumentJobPayload {
  ownerId: string
  knowledgeBaseId: string
  documentId: string
}
