import type { ApprovalRequestRecord } from '@/features/approvals/api'
import type { RunMetricsRecord, WorkflowRunRecord } from '@/features/runs/api'

export type DashboardStat = {
  label: string
  value: string
}

export type HomeAttentionItem = {
  id: string
  icon: 'approval' | 'alert'
  message: string
  workflow: string
  actionLabel: string
  to: string
}

export type HomeRunStatusKind = 'waiting' | 'succeeded' | 'failed' | 'running' | 'pending'

export type HomeRecentRun = {
  id: string
  workflow: string
  status: HomeRunStatusKind
  statusLabel: string
  cost: string
  started: string
  to: string
}

const CREDENTIAL_ERROR_PATTERN = /key|credential|token|secret|auth|unauthorized|401/i

export function formatUsd(amount: number | null | undefined, decimals = 2): string {
  const safe = typeof amount === 'number' && Number.isFinite(amount) && amount >= 0 ? amount : 0
  return `$${safe.toFixed(decimals)}`
}

export function formatRelativeTime(iso: string | null | undefined, nowMs = Date.now()): string {
  if (!iso) {
    return '—'
  }
  const timestamp = new Date(iso).getTime()
  if (!Number.isFinite(timestamp)) {
    return '—'
  }
  const seconds = Math.max(0, Math.round((nowMs - timestamp) / 1000))
  if (seconds < 60) {
    return 'Just now'
  }
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) {
    return `${minutes}m ago`
  }
  const hours = Math.round(minutes / 60)
  if (hours < 24) {
    return `${hours}h ago`
  }
  const days = Math.round(hours / 24)
  return `${days}d ago`
}

export function mapRunStatusForHome(status: string): {
  kind: HomeRunStatusKind
  label: string
} {
  switch (status) {
    case 'completed':
      return { kind: 'succeeded', label: 'Succeeded' }
    case 'failed':
      return { kind: 'failed', label: 'Failed' }
    case 'waiting_approval':
      return { kind: 'waiting', label: 'Waiting' }
    case 'running':
      return { kind: 'running', label: 'Running' }
    default:
      return { kind: 'pending', label: 'Pending' }
  }
}

export function buildDashboardStats(options: {
  metrics?: RunMetricsRecord
  pendingApprovalsCount?: number
  metricsPending: boolean
  metricsError: boolean
  approvalsPending: boolean
  approvalsError: boolean
}): DashboardStat[] {
  const {
    metrics,
    pendingApprovalsCount,
    metricsPending,
    metricsError,
    approvalsPending,
    approvalsError,
  } = options

  const runsTodayValue = metrics
    ? String(metrics.runs_today)
    : metricsPending && !metricsError
      ? '…'
      : '—'

  const successRateValue = metrics
    ? metrics.success_rate !== null
      ? `${metrics.success_rate}%`
      : '—'
    : metricsPending && !metricsError
      ? '…'
      : '—'

  const awaitingApprovalValue =
    typeof pendingApprovalsCount === 'number'
      ? String(pendingApprovalsCount)
      : approvalsPending && !approvalsError
        ? '…'
        : '—'

  const spendTodayValue = metrics
    ? formatUsd(metrics.spend_today_usd, 2)
    : metricsPending && !metricsError
      ? '…'
      : '—'

  return [
    { label: 'Runs today', value: runsTodayValue },
    { label: 'Success rate', value: successRateValue },
    { label: 'Awaiting approval', value: awaitingApprovalValue },
    { label: 'Spend today', value: spendTodayValue },
  ]
}

export function buildAttentionItems(
  approvals: ApprovalRequestRecord[],
  runs: WorkflowRunRecord[],
  maxItems = 5,
): HomeAttentionItem[] {
  const items: HomeAttentionItem[] = []

  for (const approval of approvals) {
    if (approval.status !== 'pending') {
      continue
    }
    items.push({
      id: `approval-${approval.id}`,
      icon: 'approval',
      message: approval.message?.trim() || 'Approval required to continue workflow',
      workflow: approval.workflow_name,
      actionLabel: 'Review',
      to: `/approvals?approvalId=${encodeURIComponent(approval.id)}`,
    })
    if (items.length >= maxItems) {
      return items
    }
  }

  for (const run of runs) {
    if (run.status !== 'failed') {
      continue
    }
    const rawError = run.error?.trim() || 'Execution failed'
    const message = /^run failed:/i.test(rawError) ? rawError : `Run failed: ${rawError}`
    const isCredentialIssue = CREDENTIAL_ERROR_PATTERN.test(rawError)

    items.push({
      id: `failed-run-${run.id}`,
      icon: 'alert',
      message,
      workflow: run.workflow_name ?? 'Workflow',
      actionLabel: isCredentialIssue ? 'Fix key' : 'Inspect',
      to: isCredentialIssue ? '/credentials' : `/runs?runId=${encodeURIComponent(run.id)}`,
    })
    if (items.length >= maxItems) {
      return items
    }
  }

  return items
}

export function buildRecentRuns(
  runs: WorkflowRunRecord[],
  maxItems = 10,
  nowMs = Date.now(),
): HomeRecentRun[] {
  return runs.slice(0, maxItems).map((run) => {
    const mapped = mapRunStatusForHome(run.status)
    return {
      id: run.id,
      workflow: run.workflow_name ?? 'Workflow',
      status: mapped.kind,
      statusLabel: mapped.label,
      cost: formatUsd(run.cost_usd ?? 0, 3),
      started: formatRelativeTime(run.started_at ?? run.created_at, nowMs),
      to: `/runs?runId=${encodeURIComponent(run.id)}`,
    }
  })
}
