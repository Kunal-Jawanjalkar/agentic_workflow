import { Check, CheckSquare, ExternalLink, X } from 'lucide-react'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { Button } from '@/components/ui/button'
import {
  type ApprovalFilterStatus,
  type ApprovalRequestRecord,
} from '@/features/approvals/api'
import { useApprovals, useDecideApproval } from '@/features/approvals/hooks'
import { useRunsStream } from '@/features/runs/use-runs-stream'
import { getMutationErrorMessage } from '@/lib/mutation-error'
import { cn } from '@/lib/utils'

function approvalStatusTone(status: string): string {
  switch (status) {
    case 'approved':
      return 'bg-emerald-500/15 text-emerald-400'
    case 'rejected':
      return 'bg-destructive/15 text-destructive'
    default:
      return 'bg-amber-500/15 text-amber-400'
  }
}

const FILTER_TABS: { value: ApprovalFilterStatus; label: string }[] = [
  { value: 'pending', label: 'Pending' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'all', label: 'All' },
]

export function ApprovalsPage() {
  const [searchParams] = useSearchParams()
  const [filterStatus, setFilterStatus] = useState<ApprovalFilterStatus>('pending')
  const [selectedId, setSelectedId] = useState<string | null>(() => searchParams.get('approvalId'))
  const [comment, setComment] = useState('')

  useRunsStream({ enabled: true })

  const approvalsQuery = useApprovals(filterStatus)
  const decideMutation = useDecideApproval()

  const approvals: ApprovalRequestRecord[] = approvalsQuery.data?.approvals ?? []
  const pendingCount = approvalsQuery.data?.pending_count ?? 0
  const effectiveSelectedId = selectedId ?? searchParams.get('approvalId')
  const selected =
    approvals.find((item) => item.id === effectiveSelectedId) ?? approvals[0] ?? null

  const decisionError = getMutationErrorMessage(decideMutation.error)

  const handleDecision = async (decision: 'approved' | 'rejected') => {
    if (!selected) {
      return
    }
    try {
      await decideMutation.mutateAsync({
        approvalId: selected.id,
        decision,
        ...(comment.trim() ? { comment: comment.trim() } : {}),
      })
      setComment('')
    } catch {
      // Displayed via decisionError
    }
  }

  return (
    <div className="flex h-full flex-col gap-6 p-6 md:p-8">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Approvals</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Review paused human-in-the-loop workflow steps and approve or reject continuation.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-lg border border-border/60 bg-card/40 p-1">
          {FILTER_TABS.map((tab) => (
            <button
              key={tab.value}
              type="button"
              onClick={() => {
                setFilterStatus(tab.value)
                setSelectedId(null)
              }}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
                filterStatus === tab.value
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {tab.label}
              {tab.value === 'pending' && pendingCount > 0 ? (
                <span className="rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold">
                  {pendingCount}
                </span>
              ) : null}
            </button>
          ))}
        </div>
      </header>

      {approvalsQuery.isPending ? (
        <p className="text-sm text-muted-foreground">Loading approvals…</p>
      ) : approvalsQuery.isError ? (
        <p className="text-sm text-destructive">Could not load approvals.</p>
      ) : approvals.length === 0 ? (
        <div className="rounded-xl border border-border/60 bg-card p-10 text-center">
          <CheckSquare className="mx-auto size-6 text-muted-foreground" />
          <p className="mt-2 font-medium">
            {filterStatus === 'pending'
              ? 'No pending approvals'
              : 'No matching approval requests'}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Runs that pause at an Approval node will appear here for human review.
          </p>
        </div>
      ) : (
        <div className="grid min-h-0 flex-1 gap-6 lg:grid-cols-[340px_1fr]">
          <div className="space-y-2 overflow-y-auto rounded-xl border border-border/60 bg-card/30 p-3">
            {approvals.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setSelectedId(item.id)
                  setComment('')
                  decideMutation.reset()
                }}
                className={cn(
                  'flex w-full flex-col gap-1.5 rounded-lg border px-3 py-2.5 text-left text-sm transition-colors',
                  selected?.id === item.id
                    ? 'border-primary bg-primary/10'
                    : 'border-border/50 hover:bg-muted/40',
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-medium">{item.workflow_name}</span>
                  <span
                    className={cn(
                      'shrink-0 rounded px-1.5 py-0.5 text-[11px] font-medium',
                      approvalStatusTone(item.status),
                    )}
                  >
                    {item.status}
                  </span>
                </div>
                <p className="line-clamp-2 text-xs text-muted-foreground">{item.message}</p>
                <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                  <span>{item.assignee ? `Assignee: ${item.assignee}` : item.node_id}</span>
                  <span>{new Date(item.created_at).toLocaleString()}</span>
                </div>
              </button>
            ))}
          </div>

          {selected ? (
            <div className="flex flex-col gap-4 overflow-y-auto rounded-xl border border-border/60 bg-card/30 p-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border/60 pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg font-semibold">{selected.workflow_name}</h2>
                    <Link
                      to={`/workflows/${selected.workflow_id}`}
                      className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
                    >
                      Open workflow
                      <ExternalLink className="size-3" />
                    </Link>
                  </div>
                  <p className="mt-1 font-mono text-xs text-muted-foreground">
                    Run {selected.run_id.slice(0, 8)} · Node {selected.node_id} ·{' '}
                    {selected.trigger_type}
                    {selected.is_test ? ' · Test' : ''}
                  </p>
                </div>
                <span
                  className={cn(
                    'rounded-md px-2.5 py-1 text-xs font-medium',
                    approvalStatusTone(selected.status),
                  )}
                >
                  {selected.status}
                </span>
              </div>

              <div className="space-y-1.5 rounded-lg border border-border/60 bg-background/60 p-4">
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Approval Request Message
                </p>
                <p className="text-sm leading-relaxed">{selected.message}</p>
                {selected.assignee ? (
                  <p className="pt-1 text-xs text-muted-foreground">
                    Assigned to: <span className="font-medium text-foreground">{selected.assignee}</span>
                  </p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Workflow Context / Payload
                </h3>
                <pre className="max-h-56 overflow-auto rounded-lg border border-border/60 bg-muted/30 p-3 font-mono text-xs">
                  {JSON.stringify(selected.payload ?? {}, null, 2)}
                </pre>
              </div>

              {selected.status === 'pending' ? (
                <div className="space-y-3 border-t border-border/60 pt-4">
                  <div className="space-y-1.5">
                    <label htmlFor="approval-comment" className="text-xs font-medium text-muted-foreground">
                      Decision comment (optional)
                    </label>
                    <textarea
                      id="approval-comment"
                      aria-label="Decision comment"
                      value={comment}
                      onChange={(event) => setComment(event.target.value)}
                      placeholder="Add optional context for audit history…"
                      className="min-h-20 w-full rounded-lg border border-input bg-transparent px-3 py-2 text-sm dark:bg-input/30"
                    />
                  </div>
                  {decisionError ? (
                    <p role="alert" className="text-xs text-destructive">
                      {decisionError}
                    </p>
                  ) : null}
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      disabled={decideMutation.isPending}
                      onClick={() => void handleDecision('rejected')}
                      className="gap-1.5"
                    >
                      <X className="size-4" />
                      Reject
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      disabled={decideMutation.isPending}
                      onClick={() => void handleDecision('approved')}
                      className="gap-1.5 bg-emerald-600 text-white hover:bg-emerald-500"
                    >
                      <Check className="size-4" />
                      Approve &amp; Resume
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="rounded-lg border border-border/60 bg-background/40 p-3.5 text-xs">
                  <p className="font-medium">
                    Decision: <span className="capitalize">{selected.status}</span>
                    {selected.decided_by ? ` by ${selected.decided_by}` : ''}
                    {selected.decided_at
                      ? ` on ${new Date(selected.decided_at).toLocaleString()}`
                      : ''}
                  </p>
                  {selected.decision_comment ? (
                    <p className="mt-1 text-muted-foreground">Note: {selected.decision_comment}</p>
                  ) : null}
                </div>
              )}
            </div>
          ) : null}
        </div>
      )}
    </div>
  )
}
