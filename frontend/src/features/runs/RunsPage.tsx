import { useQuery } from '@tanstack/react-query'
import { Radio } from 'lucide-react'
import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'

import { fetchRun, listRuns, type WorkflowRunRecord } from '@/features/runs/api'
import { RunDetailView } from '@/features/runs/run-ui'
import {
  runDetailQueryKey,
  runListQueryKey,
  runStatusTone,
  useRunsStream,
} from '@/features/runs/use-runs-stream'
import { cn } from '@/lib/utils'

export function RunsPage() {
  const [searchParams] = useSearchParams()
  const [selectedRunId, setSelectedRunId] = useState<string | null>(() => searchParams.get('runId'))

  const streamStatus = useRunsStream({ enabled: true })

  const runsQuery = useQuery({
    queryKey: runListQueryKey(undefined),
    queryFn: () => listRuns(),
  })

  const requestedRunId = searchParams.get('runId')
  const activeRunId = selectedRunId ?? requestedRunId ?? runsQuery.data?.[0]?.id ?? null

  const detailQuery = useQuery({
    queryKey: runDetailQueryKey(activeRunId),
    queryFn: () => fetchRun(activeRunId!),
    enabled: Boolean(activeRunId),
  })

  const runs: WorkflowRunRecord[] = runsQuery.data ?? []

  return (
    <div className="flex h-full flex-col gap-6 p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Runs</h1>
          <p className="text-sm text-muted-foreground">
            Workflow executions and per-node outputs updated live.
          </p>
        </div>
        <span
          className={cn(
            'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium',
            streamStatus === 'live'
              ? 'bg-emerald-500/15 text-emerald-400'
              : 'bg-muted text-muted-foreground',
          )}
        >
          <Radio className="size-3.5" />
          {streamStatus === 'live'
            ? 'Live (WebSocket)'
            : streamStatus === 'connecting' || streamStatus === 'reconnecting'
              ? 'Connecting…'
              : 'Offline'}
        </span>
      </div>

      {runsQuery.isPending ? (
        <p className="text-sm text-muted-foreground">Loading runs…</p>
      ) : runsQuery.isError ? (
        <p className="text-sm text-destructive">Could not load runs.</p>
      ) : runs.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No workflow runs yet. Open a workflow and click Run test to start one.
        </p>
      ) : (
        <div className="grid min-h-0 flex-1 gap-6 lg:grid-cols-[340px_1fr]">
          <div className="space-y-2 overflow-y-auto rounded-xl border border-border/60 bg-card/30 p-3">
            {runs.map((run) => (
              <button
                key={run.id}
                type="button"
                onClick={() => setSelectedRunId(run.id)}
                className={cn(
                  'flex w-full flex-col gap-1 rounded-lg border px-3 py-2.5 text-left text-sm transition-colors',
                  activeRunId === run.id
                    ? 'border-primary bg-primary/10'
                    : 'border-border/50 hover:bg-muted/40',
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-medium">
                    {run.workflow_name ?? 'Workflow'}
                  </span>
                  <span className={cn('rounded px-1.5 py-0.5 text-xs font-medium', runStatusTone(run.status))}>
                    {run.status}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>
                    {run.trigger_type}
                    {run.is_test ? ' · Test' : ''}
                  </span>
                  <span>{new Date(run.created_at).toLocaleString()}</span>
                </div>
              </button>
            ))}
          </div>

          <div className="overflow-y-auto rounded-xl border border-border/60 bg-card/30 p-4">
            <RunDetailView run={detailQuery.data} isPending={detailQuery.isPending} />
          </div>
        </div>
      )}
    </div>
  )
}
