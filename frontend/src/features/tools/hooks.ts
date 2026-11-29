import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import {
  createCustomTool,
  customToolQueryKeys,
  deleteCustomTool,
  listCustomTools,
  updateCustomTool,
  type CreateCustomToolInput,
  type UpdateCustomToolInput,
} from '@/features/tools/api'

export function useCustomTools() {
  return useQuery({
    queryKey: customToolQueryKeys.list,
    queryFn: listCustomTools,
  })
}

export function useCreateCustomTool() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: CreateCustomToolInput) => createCustomTool(input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: customToolQueryKeys.list })
    },
  })
}

export function useUpdateCustomTool() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ toolId, input }: { toolId: string; input: UpdateCustomToolInput }) =>
      updateCustomTool(toolId, input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: customToolQueryKeys.list })
    },
  })
}

export function useDeleteCustomTool() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (toolId: string) => deleteCustomTool(toolId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: customToolQueryKeys.list })
    },
  })
}
