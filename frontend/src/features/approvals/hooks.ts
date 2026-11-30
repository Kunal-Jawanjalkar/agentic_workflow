import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import {
  approvalQueryKeys,
  decideApproval,
  listApprovals,
  type ApprovalFilterStatus,
} from '@/features/approvals/api'
import { runListQueryKey } from '@/features/runs/use-runs-stream'

export function useApprovals(status: ApprovalFilterStatus = 'pending') {
  return useQuery({
    queryKey: approvalQueryKeys.list(status),
    queryFn: () => listApprovals(status),
  })
}

export function usePendingApprovalsCount() {
  const query = useQuery({
    queryKey: approvalQueryKeys.list('pending'),
    queryFn: () => listApprovals('pending'),
  })
  return query.data?.pending_count ?? 0
}

export function useDecideApproval() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      approvalId,
      decision,
      comment,
    }: {
      approvalId: string
      decision: 'approved' | 'rejected'
      comment?: string
    }) => decideApproval(approvalId, { decision, comment }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: approvalQueryKeys.all }),
        queryClient.invalidateQueries({ queryKey: runListQueryKey(undefined) }),
      ])
    },
  })
}
