import { apiRequest } from '@/lib/api'

export type ApprovalStatus = 'pending' | 'approved' | 'rejected'
export type ApprovalFilterStatus = ApprovalStatus | 'all'

export type ApprovalRequestRecord = {
  id: string
  workflow_id: string
  workflow_name: string
  workflow_version_id: string
  run_id: string
  node_run_id: string
  node_id: string
  message: string
  assignee: string | null
  status: ApprovalStatus | string
  decision_comment: string | null
  decided_by: string | null
  payload: unknown
  run_status: string
  trigger_type: string
  is_test: boolean
  created_at: string
  decided_at: string | null
}

export type ApprovalListResponse = {
  approvals: ApprovalRequestRecord[]
  pending_count: number
}

export const approvalQueryKeys = {
  all: ['approvals'] as const,
  list: (status: ApprovalFilterStatus = 'pending') => ['approvals', 'list', status] as const,
}

export function listApprovals(
  status: ApprovalFilterStatus = 'pending',
): Promise<ApprovalListResponse> {
  return apiRequest<ApprovalListResponse>(`/api/v1/approvals?status=${encodeURIComponent(status)}`)
}

export function decideApproval(
  approvalId: string,
  input: { decision: 'approved' | 'rejected'; comment?: string },
): Promise<ApprovalRequestRecord> {
  return apiRequest<ApprovalRequestRecord>(`/api/v1/approvals/${approvalId}/decision`, {
    method: 'POST',
    body: JSON.stringify(input),
  })
}
