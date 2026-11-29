import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import {
  createKnowledgeBase,
  deleteKnowledgeBase,
  deleteKnowledgeDocument,
  fetchKnowledgeBase,
  ingestKnowledgeDocument,
  knowledgeQueryKeys,
  listKnowledgeBases,
} from '@/features/knowledge/api'

export function useKnowledgeBases() {
  return useQuery({
    queryKey: knowledgeQueryKeys.list,
    queryFn: listKnowledgeBases,
  })
}

export function useKnowledgeBaseDetail(kbId: string | null) {
  return useQuery({
    queryKey: knowledgeQueryKeys.detail(kbId ?? ''),
    queryFn: () => fetchKnowledgeBase(kbId!),
    enabled: Boolean(kbId),
    refetchInterval: 3000,
  })
}

export function useCreateKnowledgeBase() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: Parameters<typeof createKnowledgeBase>[0]) => createKnowledgeBase(input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: knowledgeQueryKeys.list })
    },
  })
}

export function useDeleteKnowledgeBase() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (kbId: string) => deleteKnowledgeBase(kbId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: knowledgeQueryKeys.list })
    },
  })
}

export function useIngestDocument(kbId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: Parameters<typeof ingestKnowledgeDocument>[1]) =>
      ingestKnowledgeDocument(kbId, input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: knowledgeQueryKeys.detail(kbId) })
      await queryClient.invalidateQueries({ queryKey: knowledgeQueryKeys.list })
    },
  })
}

export function useDeleteDocument(kbId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (docId: string) => deleteKnowledgeDocument(kbId, docId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: knowledgeQueryKeys.detail(kbId) })
      await queryClient.invalidateQueries({ queryKey: knowledgeQueryKeys.list })
    },
  })
}
