import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'

import { approvalQueryKeys } from '@/features/approvals/api'
import type { NodeRunRecord, WorkflowRunRecord } from '@/features/runs/api'

export type RunsStreamStatus = 'connecting' | 'live' | 'reconnecting' | 'offline'

export type RunStreamMessage =
  | { type: 'connected'; workflowId: string | null }
  | { type: 'run.upserted'; workflowId: string; run: WorkflowRunRecord }
  | { type: 'node_run.upserted'; workflowId: string; runId: string; nodeRun: NodeRunRecord }

export function runStatusTone(status: string): string {
  switch (status) {
    case 'completed':
      return 'bg-emerald-500/15 text-emerald-400'
    case 'failed':
      return 'bg-destructive/15 text-destructive'
    case 'running':
      return 'bg-sky-500/15 text-sky-400'
    default:
      return 'bg-amber-500/15 text-amber-400'
  }
}

export function isActiveRunStatus(status: string): boolean {
  return status === 'pending' || status === 'running' || status === 'waiting_approval'
}

export function runListQueryKey(workflowId?: string) {
  return ['runs', 'list', workflowId ?? 'all'] as const
}

export function runDetailQueryKey(runId: string | null) {
  return ['runs', 'detail', runId] as const
}

export const runMetricsQueryKey = ['runs', 'metrics'] as const

export function buildRunsWsUrl(workflowId?: string): string {
  const apiBase = import.meta.env.VITE_API_URL
  const baseOrigin =
    typeof apiBase === 'string' && apiBase.length > 0
      ? apiBase.replace(/^http/i, 'ws').replace(/\/+$/, '')
      : `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}`
  const qs = workflowId ? `?workflowId=${encodeURIComponent(workflowId)}` : ''
  return `${baseOrigin}/api/v1/ws/runs${qs}`
}

export function mergeRunIntoList(
  current: WorkflowRunRecord[] | undefined,
  incoming: WorkflowRunRecord,
): WorkflowRunRecord[] {
  const list = current ?? []
  const idx = list.findIndex((item) => item.id === incoming.id)
  if (idx === -1) {
    return [incoming, ...list]
  }
  const existing = list[idx]!
  const next = [...list]
  next[idx] = {
    ...existing,
    ...incoming,
    workflow_name: incoming.workflow_name ?? existing.workflow_name,
    node_run_count: incoming.node_run_count ?? existing.node_run_count,
    cost_usd: incoming.cost_usd ?? existing.cost_usd,
  }
  return next
}

export function mergeNodeRunIntoDetail(
  detail: WorkflowRunRecord | undefined,
  runId: string,
  nodeRun: NodeRunRecord,
): WorkflowRunRecord | undefined {
  if (!detail || detail.id !== runId) {
    return detail
  }
  const existingRuns = detail.node_runs ?? []
  const idx = existingRuns.findIndex((item) => item.id === nodeRun.id)
  const nextRuns =
    idx === -1
      ? [...existingRuns, nodeRun].sort(
          (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
        )
      : existingRuns.map((item, i) => (i === idx ? { ...item, ...nodeRun } : item))

  return {
    ...detail,
    node_runs: nextRuns,
    node_run_count: nextRuns.length,
  }
}

export function useRunsStream(options: {
  workflowId?: string
  enabled?: boolean
}): RunsStreamStatus {
  const { workflowId, enabled = true } = options
  const queryClient = useQueryClient()
  const [status, setStatus] = useState<RunsStreamStatus>(() =>
    !enabled || typeof WebSocket === 'undefined' ? 'offline' : 'connecting',
  )
  const retryAttemptRef = useRef(0)

  useEffect(() => {
    if (!enabled || typeof WebSocket === 'undefined') {
      return
    }

    let disposed = false
    let socket: WebSocket | null = null
    let reconnectTimer: number | null = null

    const connect = () => {
      if (disposed) {
        return
      }
      setStatus(retryAttemptRef.current > 0 ? 'reconnecting' : 'connecting')
      socket = new WebSocket(buildRunsWsUrl(workflowId))

      socket.onopen = () => {
        if (disposed) {
          socket?.close()
          return
        }
        retryAttemptRef.current = 0
        setStatus('live')
      }

      socket.onmessage = (event) => {
        if (typeof event.data !== 'string') {
          return
        }
        let msg: RunStreamMessage
        try {
          msg = JSON.parse(event.data) as RunStreamMessage
        } catch {
          return
        }

        if (msg.type === 'connected') {
          setStatus('live')
          return
        }

        if (msg.type === 'run.upserted') {
          queryClient.setQueryData<WorkflowRunRecord[]>(
            runListQueryKey(msg.workflowId),
            (prev) => mergeRunIntoList(prev, msg.run),
          )
          queryClient.setQueryData<WorkflowRunRecord[]>(runListQueryKey(undefined), (prev) =>
            mergeRunIntoList(prev, msg.run),
          )
          queryClient.setQueryData<WorkflowRunRecord>(runDetailQueryKey(msg.run.id), (prev) =>
            prev
              ? {
                  ...prev,
                  ...msg.run,
                  workflow_name: msg.run.workflow_name ?? prev.workflow_name,
                  node_runs: prev.node_runs,
                }
              : prev,
          )
          void queryClient.invalidateQueries({ queryKey: approvalQueryKeys.all })
          void queryClient.invalidateQueries({ queryKey: runMetricsQueryKey })
          return
        }

        if (msg.type === 'node_run.upserted') {
          let isNewNodeRun = false
          queryClient.setQueryData<WorkflowRunRecord>(runDetailQueryKey(msg.runId), (prev) => {
            if (prev && !(prev.node_runs ?? []).some((n) => n.id === msg.nodeRun.id)) {
              isNewNodeRun = true
            }
            return mergeNodeRunIntoDetail(prev, msg.runId, msg.nodeRun)
          })
          void queryClient.invalidateQueries({ queryKey: runMetricsQueryKey })
          if (isNewNodeRun) {
            const bumpCount = (list: WorkflowRunRecord[] | undefined) =>
              list?.map((r) =>
                r.id === msg.runId
                  ? { ...r, node_run_count: (r.node_run_count ?? 0) + 1 }
                  : r,
              )
            queryClient.setQueryData<WorkflowRunRecord[]>(
              runListQueryKey(msg.workflowId),
              bumpCount,
            )
            queryClient.setQueryData<WorkflowRunRecord[]>(runListQueryKey(undefined), bumpCount)
          }
        }
      }

      socket.onerror = () => {
        // Closed handler below schedules reconnect cleanly
      }

      socket.onclose = () => {
        if (disposed) {
          return
        }
        const delayMs = Math.min(15_000, 1000 * 2 ** retryAttemptRef.current)
        retryAttemptRef.current += 1
        setStatus('reconnecting')
        reconnectTimer = window.setTimeout(connect, delayMs)
      }
    }

    connect()

    return () => {
      disposed = true
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer)
      }
      if (socket && (socket.readyState === WebSocket.CONNECTING || socket.readyState === WebSocket.OPEN)) {
        socket.close()
      }
    }
  }, [enabled, queryClient, workflowId])

  return enabled && typeof WebSocket !== 'undefined' ? status : 'offline'
}
