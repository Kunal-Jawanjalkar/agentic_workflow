import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  mergeNodeRunIntoDetail,
  mergeRunIntoList,
  runDetailQueryKey,
  runListQueryKey,
  useRunsStream,
} from './use-runs-stream'

class MockWebSocket {
  static CONNECTING = 0
  static OPEN = 1
  static CLOSING = 2
  static CLOSED = 3
  static instances: MockWebSocket[] = []

  readonly url: string
  readyState = MockWebSocket.CONNECTING
  onopen: (() => void) | null = null
  onmessage: ((event: { data: string }) => void) | null = null
  onerror: (() => void) | null = null
  onclose: (() => void) | null = null
  close = vi.fn(() => {
    this.readyState = MockWebSocket.CLOSED
  })

  constructor(url: string) {
    this.url = url
    MockWebSocket.instances.push(this)
  }

  emitOpen() {
    this.readyState = MockWebSocket.OPEN
    this.onopen?.()
  }

  emitMessage(payload: unknown) {
    this.onmessage?.({ data: JSON.stringify(payload) })
  }
}

describe('useRunsStream helpers & WebSocket cache updates', () => {
  beforeEach(() => {
    MockWebSocket.instances = []
    vi.stubGlobal('WebSocket', MockWebSocket)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('merges run and node_run updates cleanly', () => {
    const baseRun = {
      id: 'run-1',
      workflow_id: 'wf-1',
      workflow_version_id: 'ver-1',
      workflow_name: 'Demo',
      status: 'pending',
      trigger_type: 'manual',
      is_test: true,
      trigger_input: {},
      output: null,
      error: null,
      node_run_count: 0,
      started_at: null,
      finished_at: null,
      created_at: '2026-11-29T10:00:00.000Z',
    }

    const inserted = mergeRunIntoList(undefined, baseRun)
    expect(inserted).toHaveLength(1)

    const updatedList = mergeRunIntoList(inserted, {
      ...baseRun,
      workflow_name: undefined,
      status: 'completed',
    })
    expect(updatedList[0]).toMatchObject({ status: 'completed', workflow_name: 'Demo' })

    const withNode = mergeNodeRunIntoDetail({ ...baseRun, node_runs: [] }, 'run-1', {
      id: 'nr-1',
      run_id: 'run-1',
      node_id: 'trigger-1',
      node_type: 'trigger',
      status: 'completed',
      input: {},
      output: { ok: true },
      error: null,
      attempt: 1,
      started_at: '2026-11-29T10:00:01.000Z',
      finished_at: '2026-11-29T10:00:01.000Z',
      created_at: '2026-11-29T10:00:01.000Z',
    })
    expect(withNode?.node_runs).toHaveLength(1)
    expect(withNode?.node_run_count).toBe(1)
  })

  it('subscribes over WebSocket and updates list and detail caches on live messages', () => {
    const queryClient = new QueryClient()
    queryClient.setQueryData(runListQueryKey('wf-1'), [])
    queryClient.setQueryData(runDetailQueryKey('run-1'), {
      id: 'run-1',
      workflow_id: 'wf-1',
      workflow_version_id: 'ver-1',
      status: 'pending',
      trigger_type: 'manual',
      is_test: true,
      trigger_input: {},
      output: null,
      error: null,
      node_runs: [],
      started_at: null,
      finished_at: null,
      created_at: '2026-11-29T10:00:00.000Z',
    })

    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    )

    const { result } = renderHook(
      () => useRunsStream({ workflowId: 'wf-1', enabled: true }),
      { wrapper },
    )

    expect(MockWebSocket.instances).toHaveLength(1)
    expect(MockWebSocket.instances[0]!.url).toContain('/api/v1/ws/runs?workflowId=wf-1')

    act(() => {
      MockWebSocket.instances[0]!.emitOpen()
    })
    expect(result.current).toBe('live')

    act(() => {
      MockWebSocket.instances[0]!.emitMessage({
        type: 'run.upserted',
        workflowId: 'wf-1',
        run: {
          id: 'run-1',
          workflow_id: 'wf-1',
          workflow_version_id: 'ver-1',
          status: 'running',
          trigger_type: 'manual',
          is_test: true,
          trigger_input: {},
          output: null,
          error: null,
          started_at: '2026-11-29T10:00:01.000Z',
          finished_at: null,
          created_at: '2026-11-29T10:00:00.000Z',
        },
      })
      MockWebSocket.instances[0]!.emitMessage({
        type: 'node_run.upserted',
        workflowId: 'wf-1',
        runId: 'run-1',
        nodeRun: {
          id: 'nr-1',
          run_id: 'run-1',
          node_id: 'agent-1',
          node_type: 'agent',
          status: 'completed',
          input: {},
          output: { text: 'Sunny 24C' },
          error: null,
          attempt: 1,
          started_at: '2026-11-29T10:00:01.000Z',
          finished_at: '2026-11-29T10:00:02.000Z',
          created_at: '2026-11-29T10:00:01.000Z',
        },
      })
    })

    const listData = queryClient.getQueryData<{ status: string }[]>(runListQueryKey('wf-1'))
    expect(listData?.[0]?.status).toBe('running')

    const detailData = queryClient.getQueryData<{
      status: string
      node_runs: { node_id: string; output: { text: string } }[]
    }>(runDetailQueryKey('run-1'))
    expect(detailData?.status).toBe('running')
    expect(detailData?.node_runs[0]?.output).toEqual({ text: 'Sunny 24C' })
  })
})
