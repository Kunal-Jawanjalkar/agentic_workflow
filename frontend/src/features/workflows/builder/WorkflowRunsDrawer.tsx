import { useQuery } from '@tanstack/react-query'
import { History, Play, Radio, X } from 'lucide-react'
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'

import { Button } from '@/components/ui/button'
import { fetchRun, type WorkflowRunRecord } from '@/features/runs/api'
import { RunDetailView } from '@/features/runs/run-ui'
import {
  runDetailQueryKey,
  runStatusTone,
  type RunsStreamStatus,
} from '@/features/runs/use-runs-stream'
import { cn } from '@/lib/utils'

const DEFAULT_DRAWER_HEIGHT = 288
const MIN_DRAWER_HEIGHT = 160
const KEYBOARD_STEP_PX = 24

function clampDrawerHeight(nextHeight: number): number {
  const viewportCap =
    typeof window !== 'undefined' && window.innerHeight > 0
      ? Math.max(MIN_DRAWER_HEIGHT, window.innerHeight - 160)
      : 720
  return Math.min(viewportCap, Math.max(MIN_DRAWER_HEIGHT, Math.round(nextHeight)))
}

type WorkflowRunsDrawerProps = {
  runs: WorkflowRunRecord[]
  isRunsLoading: boolean
  isRunsError: boolean
  selectedRunId: string | null
  onSelectRun: (runId: string) => void
  streamStatus: RunsStreamStatus
  onClose: () => void
  onRunTest?: () => void
  isRunningTest?: boolean
  runTestDisabled?: boolean
}

export function WorkflowRunsDrawer({
  runs,
  isRunsLoading,
  isRunsError,
  selectedRunId,
  onSelectRun,
  streamStatus,
  onClose,
  onRunTest,
  isRunningTest = false,
  runTestDisabled = false,
}: WorkflowRunsDrawerProps) {
  const activeRunId = selectedRunId ?? runs[0]?.id ?? null
  const [height, setHeight] = useState(DEFAULT_DRAWER_HEIGHT)
  const [isResizing, setIsResizing] = useState(false)
  const dragStateRef = useRef<{ startY: number; startHeight: number } | null>(null)

  useEffect(() => {
    if (!isResizing) {
      return
    }
    const handlePointerMove = (event: PointerEvent) => {
      const drag = dragStateRef.current
      if (!drag) {
        return
      }
      const deltaY = drag.startY - event.clientY
      setHeight(clampDrawerHeight(drag.startHeight + deltaY))
    }
    const stopResizing = () => {
      dragStateRef.current = null
      setIsResizing(false)
    }

    window.addEventListener('pointermove', handlePointerMove)
    window.addEventListener('pointerup', stopResizing)
    window.addEventListener('pointercancel', stopResizing)
    return () => {
      window.removeEventListener('pointermove', handlePointerMove)
      window.removeEventListener('pointerup', stopResizing)
      window.removeEventListener('pointercancel', stopResizing)
    }
  }, [isResizing])

  const handleResizePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 && event.pointerType === 'mouse') {
      return
    }
    event.preventDefault()
    dragStateRef.current = { startY: event.clientY, startHeight: height }
    setIsResizing(true)
  }

  const handleResizeKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowUp') {
      event.preventDefault()
      setHeight((current) => clampDrawerHeight(current + KEYBOARD_STEP_PX))
    } else if (event.key === 'ArrowDown') {
      event.preventDefault()
      setHeight((current) => clampDrawerHeight(current - KEYBOARD_STEP_PX))
    }
  }

  const detailQuery = useQuery({
    queryKey: runDetailQueryKey(activeRunId),
    queryFn: () => fetchRun(activeRunId!),
    enabled: Boolean(activeRunId),
  })

  return (
    <section
      aria-label="Workflow runs"
      style={{ height: `${height}px` }}
      className={cn(
        'flex shrink-0 flex-col border-t border-border/70 bg-card/95',
        isResizing && 'select-none',
      )}
    >
      <div
        role="separator"
        tabIndex={0}
        aria-orientation="horizontal"
        aria-label="Resize workflow runs panel"
        aria-valuemin={MIN_DRAWER_HEIGHT}
        aria-valuenow={height}
        title="Drag to resize (double-click to reset)"
        onPointerDown={handleResizePointerDown}
        onDoubleClick={() => setHeight(DEFAULT_DRAWER_HEIGHT)}
        onKeyDown={handleResizeKeyDown}
        className={cn(
          'flex h-2 w-full shrink-0 cursor-row-resize items-center justify-center transition-colors hover:bg-primary/15 focus-visible:bg-primary/20 focus-visible:outline-none',
          isResizing && 'bg-primary/25',
        )}
      >
        <span className="h-0.5 w-10 rounded-full bg-border" />
      </div>
      <div className="flex items-center justify-between gap-2 border-b border-border/60 px-4 py-2">
        <div className="flex items-center gap-2.5">
          <History className="size-4 text-muted-foreground" />
          <h2 className="text-sm font-medium">Workflow Runs</h2>
          <span
            className={cn(
              'inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium',
              streamStatus === 'live'
                ? 'bg-emerald-500/15 text-emerald-400'
                : 'bg-muted text-muted-foreground',
            )}
          >
            <Radio className="size-3" />
            {streamStatus === 'live'
              ? 'Live'
              : streamStatus === 'connecting' || streamStatus === 'reconnecting'
                ? 'Connecting…'
                : 'Offline'}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {onRunTest ? (
            <Button
              type="button"
              variant="outline"
              size="xs"
              disabled={runTestDisabled || isRunningTest}
              onClick={onRunTest}
              className="gap-1"
            >
              <Play className="size-3" />
              {isRunningTest ? 'Running…' : 'Run test'}
            </Button>
          ) : null}
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label="Close runs panel"
            onClick={onClose}
          >
            <X className="size-4" />
          </Button>
        </div>
      </div>

      <div className="min-h-0 flex-1">
        {isRunsLoading ? (
          <div className="p-4 text-xs text-muted-foreground">Loading runs…</div>
        ) : isRunsError ? (
          <div className="p-4 text-xs text-destructive">Could not load workflow runs.</div>
        ) : runs.length === 0 ? (
          <div className="flex h-full items-center justify-center p-4 text-xs text-muted-foreground">
            No runs for this workflow yet. Click Run test to start one.
          </div>
        ) : (
          <div className="grid h-full min-h-0 grid-cols-1 md:grid-cols-[260px_1fr]">
            <div className="space-y-1.5 overflow-y-auto border-b border-border/60 p-2.5 md:border-r md:border-b-0">
              {runs.map((run) => (
                <button
                  key={run.id}
                  type="button"
                  onClick={() => onSelectRun(run.id)}
                  className={cn(
                    'flex w-full flex-col gap-1 rounded-lg border px-2.5 py-2 text-left text-xs transition-colors',
                    activeRunId === run.id
                      ? 'border-primary bg-primary/10'
                      : 'border-border/50 hover:bg-muted/40',
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-mono text-[11px] font-medium">
                      {run.id.slice(0, 8)}
                    </span>
                    <span
                      className={cn(
                        'rounded px-1.5 py-0.5 text-[11px] font-medium',
                        runStatusTone(run.status),
                      )}
                    >
                      {run.status}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                    <span>
                      {run.trigger_type}
                      {run.is_test ? ' · Test' : ''}
                    </span>
                    <span className="truncate">{new Date(run.created_at).toLocaleTimeString()}</span>
                  </div>
                </button>
              ))}
            </div>

            <div className="overflow-y-auto p-3.5">
              <RunDetailView
                run={detailQuery.data ?? runs.find((item) => item.id === activeRunId)}
                isPending={detailQuery.isPending && !runs.some((item) => item.id === activeRunId)}
                compact
              />
            </div>
          </div>
        )}
      </div>
    </section>
  )
}
