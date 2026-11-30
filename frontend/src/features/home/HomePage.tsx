import { useQuery } from '@tanstack/react-query'
import { AlertTriangle, Hand, MoreHorizontal, Plus } from 'lucide-react'
import { useMemo } from 'react'
import { Link } from 'react-router-dom'

import { buttonVariants } from '@/components/ui/button'
import { useApprovals } from '@/features/approvals/hooks'
import { getGreeting } from '@/features/home/get-greeting'
import {
  buildAttentionItems,
  buildDashboardStats,
  buildRecentRuns,
  type HomeRunStatusKind,
} from '@/features/home/home-data'
import { fetchRunMetrics, listRuns } from '@/features/runs/api'
import {
  runListQueryKey,
  runMetricsQueryKey,
  useRunsStream,
} from '@/features/runs/use-runs-stream'
import { cn } from '@/lib/utils'

const statusStyles: Record<HomeRunStatusKind, string> = {
  waiting: 'bg-amber-500/15 text-amber-400',
  succeeded: 'bg-emerald-500/15 text-emerald-400',
  failed: 'bg-red-500/15 text-red-400',
  running: 'bg-sky-500/15 text-sky-400',
  pending: 'bg-amber-500/15 text-amber-400',
}

export function HomePage() {
  useRunsStream({ enabled: true })

  const metricsQuery = useQuery({
    queryKey: runMetricsQueryKey,
    queryFn: () => fetchRunMetrics(),
  })

  const approvalsQuery = useApprovals('pending')

  const runsQuery = useQuery({
    queryKey: runListQueryKey(undefined),
    queryFn: () => listRuns(),
  })

  const dashboardStats = useMemo(
    () =>
      buildDashboardStats({
        metrics: metricsQuery.data,
        pendingApprovalsCount: approvalsQuery.data?.pending_count,
        metricsPending: metricsQuery.isPending,
        metricsError: metricsQuery.isError,
        approvalsPending: approvalsQuery.isPending,
        approvalsError: approvalsQuery.isError,
      }),
    [
      approvalsQuery.data?.pending_count,
      approvalsQuery.isError,
      approvalsQuery.isPending,
      metricsQuery.data,
      metricsQuery.isError,
      metricsQuery.isPending,
    ],
  )

  const attentionItems = useMemo(
    () =>
      buildAttentionItems(
        approvalsQuery.data?.approvals ?? [],
        runsQuery.data ?? [],
      ),
    [approvalsQuery.data?.approvals, runsQuery.data],
  )

  const recentRuns = useMemo(
    () => buildRecentRuns(runsQuery.data ?? []),
    [runsQuery.data],
  )

  const attentionLoading =
    (approvalsQuery.isPending && runsQuery.isPending) ||
    (approvalsQuery.isPending && attentionItems.length === 0)
  const attentionError = approvalsQuery.isError && runsQuery.isError

  return (
    <div className="flex min-h-full flex-col gap-8 p-6 md:p-8">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-2xl font-semibold tracking-tight">{getGreeting()}</h1>
        <div className="flex items-center gap-2">
          <Link
            to="/workflows/new"
            className={buttonVariants({ className: 'gap-1.5' })}
          >
            <Plus className="size-4" />
            New workflow
          </Link>
          <Link
            to="/runs"
            title="View all runs"
            aria-label="More actions"
            className={buttonVariants({ variant: 'outline', size: 'icon' })}
          >
            <MoreHorizontal className="size-4" />
          </Link>
        </div>
      </header>

      <section
        aria-label="Dashboard metrics"
        className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        {dashboardStats.map((stat) => (
          <div
            key={stat.label}
            className="rounded-xl border border-border/60 bg-card px-5 py-4"
          >
            <p className="text-sm text-muted-foreground">{stat.label}</p>
            <p className="mt-2 text-3xl font-semibold tabular-nums">{stat.value}</p>
          </div>
        ))}
      </section>

      <section aria-labelledby="attention-heading">
        <h2 id="attention-heading" className="mb-3 text-lg font-medium">
          Needs your attention
        </h2>
        <div className="overflow-hidden rounded-xl border border-border/60 bg-card">
          {attentionLoading ? (
            <p className="px-5 py-6 text-sm text-muted-foreground">
              Loading attention items…
            </p>
          ) : attentionError ? (
            <p className="px-5 py-6 text-sm text-destructive">
              Could not load attention items.
            </p>
          ) : attentionItems.length === 0 ? (
            <p className="px-5 py-6 text-sm text-muted-foreground">
              Nothing needs your attention right now.
            </p>
          ) : (
            <ul className="divide-y divide-border/60">
              {attentionItems.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    {item.icon === 'approval' ? (
                      <Hand
                        className="mt-0.5 size-4 shrink-0 text-amber-400"
                        aria-hidden
                      />
                    ) : (
                      <AlertTriangle
                        className="mt-0.5 size-4 shrink-0 text-red-400"
                        aria-hidden
                      />
                    )}
                    <div className="min-w-0">
                      <p className="text-sm font-medium leading-snug">{item.message}</p>
                      <p className="mt-1 text-sm text-muted-foreground">{item.workflow}</p>
                    </div>
                  </div>
                  <Link
                    to={item.to}
                    className={buttonVariants({
                      variant: 'outline',
                      size: 'sm',
                      className: 'shrink-0',
                    })}
                  >
                    {item.actionLabel}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <section aria-labelledby="recent-runs-heading">
        <h2 id="recent-runs-heading" className="mb-3 text-lg font-medium">
          Recent runs
        </h2>
        <div className="overflow-hidden rounded-xl border border-border/60 bg-card">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-border/60 text-muted-foreground">
                <th className="px-5 py-3 font-medium">Workflow</th>
                <th className="px-5 py-3 font-medium">Status</th>
                <th className="px-5 py-3 font-medium">Cost</th>
                <th className="px-5 py-3 font-medium">Started</th>
              </tr>
            </thead>
            <tbody>
              {runsQuery.isPending ? (
                <tr>
                  <td
                    colSpan={4}
                    className="px-5 py-6 text-center text-muted-foreground"
                  >
                    Loading recent runs…
                  </td>
                </tr>
              ) : runsQuery.isError ? (
                <tr>
                  <td
                    colSpan={4}
                    className="px-5 py-6 text-center text-destructive"
                  >
                    Could not load recent runs.
                  </td>
                </tr>
              ) : recentRuns.length === 0 ? (
                <tr>
                  <td
                    colSpan={4}
                    className="px-5 py-6 text-center text-muted-foreground"
                  >
                    No workflow runs yet.
                  </td>
                </tr>
              ) : (
                recentRuns.map((run) => (
                  <tr key={run.id} className="border-b border-border/40 last:border-0">
                    <td className="px-5 py-3.5 font-medium">
                      <Link
                        to={run.to}
                        className="rounded-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {run.workflow}
                      </Link>
                    </td>
                    <td className="px-5 py-3.5">
                      <span
                        className={cn(
                          'inline-flex rounded-md px-2 py-0.5 text-xs font-medium',
                          statusStyles[run.status],
                        )}
                      >
                        {run.statusLabel}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 tabular-nums text-muted-foreground">
                      {run.cost}
                    </td>
                    <td className="px-5 py-3.5 text-muted-foreground">{run.started}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}
