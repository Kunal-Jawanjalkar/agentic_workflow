import type { WorkflowRunRecord } from '@/features/runs/api'
import { isActiveRunStatus, runStatusTone } from '@/features/runs/use-runs-stream'
import { cn } from '@/lib/utils'

export function RunDetailView({
  run,
  isPending = false,
  compact = false,
}: {
  run: WorkflowRunRecord | undefined
  isPending?: boolean
  compact?: boolean
}) {
  if (isPending) {
    return <p className="text-sm text-muted-foreground">Loading run details…</p>
  }

  if (!run) {
    return (
      <p className="text-xs text-muted-foreground">
        Select a run to inspect per-node inputs, outputs, and status.
      </p>
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-3">
        <div className="min-w-0">
          <h2 className={cn('truncate font-semibold', compact ? 'text-sm' : 'text-base')}>
            {run.workflow_name ?? 'Workflow Run'}
          </h2>
          <p className="truncate font-mono text-[11px] text-muted-foreground">
            Run ID: {run.id} · {run.trigger_type}
            {run.is_test ? ' · Test' : ''}
          </p>
        </div>
        <span className={cn('rounded px-2 py-0.5 text-xs font-medium', runStatusTone(run.status))}>
          {run.status}
        </span>
      </div>

      {run.error ? (
        <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
          {run.error}
        </div>
      ) : null}

      <div className="space-y-2.5">
        <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          Node Executions ({(run.node_runs ?? []).length})
        </h3>
        {(run.node_runs ?? []).length === 0 ? (
          <p className="text-xs text-muted-foreground">
            {isActiveRunStatus(run.status)
              ? 'Waiting for first node to start…'
              : 'No node execution records captured.'}
          </p>
        ) : (
          (run.node_runs ?? []).map((nodeRun) => (
            <div
              key={nodeRun.id}
              className="space-y-2 rounded-lg border border-border/60 bg-background/50 p-3 text-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-medium">
                  {nodeRun.node_id}{' '}
                  <span className="text-muted-foreground">({nodeRun.node_type})</span>
                </span>
                <span
                  className={cn(
                    'shrink-0 rounded px-1.5 py-0.5 font-medium',
                    runStatusTone(nodeRun.status),
                  )}
                >
                  {nodeRun.status}
                </span>
              </div>
              {nodeRun.error ? <p className="text-destructive">{nodeRun.error}</p> : null}
              {nodeRun.output != null ? (
                <pre className="max-h-40 overflow-auto rounded bg-muted/40 p-2 font-mono text-[11px]">
                  {JSON.stringify(nodeRun.output, null, 2)}
                </pre>
              ) : null}
            </div>
          ))
        )}
      </div>
    </div>
  )
}
