import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import * as approvalsApi from '@/features/approvals/api'
import * as runsApi from '@/features/runs/api'
import { createQueryWrapper } from '@/test/test-utils'

import {
  buildAttentionItems,
  buildRecentRuns,
  formatUsd,
} from './home-data'
import { HomePage } from './HomePage'

vi.mock('@/features/home/get-greeting', () => ({
  getGreeting: () => 'Good evening',
}))

vi.mock('@/features/runs/use-runs-stream', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/runs/use-runs-stream')>()
  return {
    ...actual,
    useRunsStream: () => 'live' as const,
  }
})

vi.mock('@/features/approvals/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/approvals/api')>()
  return {
    ...actual,
    listApprovals: vi.fn(),
  }
})

vi.mock('@/features/runs/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/runs/api')>()
  return {
    ...actual,
    fetchRunMetrics: vi.fn(),
    listRuns: vi.fn(),
  }
})

function renderHomePage() {
  const Wrapper = createQueryWrapper()
  return render(
    <MemoryRouter>
      <Wrapper>
        <HomePage />
      </Wrapper>
    </MemoryRouter>,
  )
}

describe('HomePage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renders live metrics, attention items, and recent runs from backend APIs', async () => {
    vi.mocked(runsApi.fetchRunMetrics).mockResolvedValue({
      runs_today: 128,
      completed_runs: 94,
      failed_runs: 6,
      success_rate: 94,
      spend_today_usd: 1.82,
    })

    vi.mocked(approvalsApi.listApprovals).mockResolvedValue({
      pending_count: 3,
      approvals: [
        {
          id: 'apr-1',
          workflow_id: 'wf-support',
          workflow_name: 'Support triage',
          workflow_version_id: 'ver-1',
          run_id: 'run-1',
          node_run_id: 'nr-1',
          node_id: 'approval-1',
          message: 'Refund of $240 for order #8821 needs approval',
          assignee: null,
          status: 'pending',
          decision_comment: null,
          decided_by: null,
          payload: {},
          run_status: 'waiting_approval',
          trigger_type: 'webhook',
          is_test: false,
          created_at: new Date(Date.now() - 2 * 60_000).toISOString(),
          decided_at: null,
        },
      ],
    })

    vi.mocked(runsApi.listRuns).mockResolvedValue([
      {
        id: 'run-1',
        workflow_id: 'wf-support',
        workflow_version_id: 'ver-1',
        workflow_name: 'Support triage',
        status: 'waiting_approval',
        trigger_type: 'webhook',
        is_test: false,
        trigger_input: {},
        output: null,
        error: null,
        cost_usd: 0.012,
        started_at: new Date(Date.now() - 2 * 60_000).toISOString(),
        finished_at: null,
        created_at: new Date(Date.now() - 2 * 60_000).toISOString(),
      },
      {
        id: 'run-2',
        workflow_id: 'wf-pr',
        workflow_version_id: 'ver-2',
        workflow_name: 'PR summary',
        status: 'completed',
        trigger_type: 'manual',
        is_test: false,
        trigger_input: {},
        output: { text: 'Summary ready' },
        error: null,
        cost_usd: 0.004,
        started_at: new Date(Date.now() - 9 * 60_000).toISOString(),
        finished_at: new Date(Date.now() - 8 * 60_000).toISOString(),
        created_at: new Date(Date.now() - 9 * 60_000).toISOString(),
      },
      {
        id: 'run-3',
        workflow_id: 'wf-lead',
        workflow_version_id: 'ver-3',
        workflow_name: 'Lead scoring',
        status: 'failed',
        trigger_type: 'webhook',
        is_test: false,
        trigger_input: {},
        output: null,
        error: 'Slack key is invalid',
        cost_usd: 0,
        started_at: new Date(Date.now() - 21 * 60_000).toISOString(),
        finished_at: new Date(Date.now() - 21 * 60_000).toISOString(),
        created_at: new Date(Date.now() - 21 * 60_000).toISOString(),
      },
    ])

    renderHomePage()

    expect(await screen.findByText('128')).toBeInTheDocument()
    expect(screen.getByText('94%')).toBeInTheDocument()
    expect(screen.getByText('3')).toBeInTheDocument()
    expect(screen.getByText('$1.82')).toBeInTheDocument()

    expect(
      screen.getByText('Refund of $240 for order #8821 needs approval'),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Review' })).toHaveAttribute(
      'href',
      '/approvals?approvalId=apr-1',
    )

    expect(screen.getByText('Run failed: Slack key is invalid')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Fix key' })).toHaveAttribute(
      'href',
      '/credentials',
    )

    expect(screen.getByText('Waiting')).toBeInTheDocument()
    expect(screen.getByText('Succeeded')).toBeInTheDocument()
    expect(screen.getByText('Failed')).toBeInTheDocument()
    expect(screen.getByText('$0.012')).toBeInTheDocument()
    expect(screen.getByText('$0.004')).toBeInTheDocument()
    expect(screen.getByText('$0.000')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'New workflow' })).toHaveAttribute(
      'href',
      '/workflows/new',
    )
  })

  it('shows clean empty states when there are no runs or attention items', async () => {
    vi.mocked(runsApi.fetchRunMetrics).mockResolvedValue({
      runs_today: 0,
      completed_runs: 0,
      failed_runs: 0,
      success_rate: null,
      spend_today_usd: 0,
    })
    vi.mocked(approvalsApi.listApprovals).mockResolvedValue({
      pending_count: 0,
      approvals: [],
    })
    vi.mocked(runsApi.listRuns).mockResolvedValue([])

    renderHomePage()

    expect(await screen.findByText('Nothing needs your attention right now.')).toBeInTheDocument()
    expect(screen.getByText('No workflow runs yet.')).toBeInTheDocument()
    expect(screen.getByText('$0.00')).toBeInTheDocument()
  })
})

describe('home-data helpers', () => {
  it('formats USD values and builds attention/run view models', () => {
    expect(formatUsd(1.823, 2)).toBe('$1.82')
    expect(formatUsd(0.012, 3)).toBe('$0.012')

    const attention = buildAttentionItems([], [
      {
        id: 'run-fail',
        workflow_id: 'wf-1',
        workflow_version_id: 'ver-1',
        workflow_name: 'Order sync',
        status: 'failed',
        trigger_type: 'manual',
        is_test: false,
        trigger_input: {},
        output: null,
        error: 'HTTP 502 from downstream server',
        started_at: '2026-11-30T10:00:00.000Z',
        finished_at: '2026-11-30T10:00:05.000Z',
        created_at: '2026-11-30T10:00:00.000Z',
      },
    ])
    expect(attention[0]).toMatchObject({
      actionLabel: 'Inspect',
      to: '/runs?runId=run-fail',
      message: 'Run failed: HTTP 502 from downstream server',
    })

    const rows = buildRecentRuns(
      [
        {
          id: 'r1',
          workflow_id: 'wf-1',
          workflow_version_id: 'ver-1',
          workflow_name: 'PR summary',
          status: 'completed',
          trigger_type: 'manual',
          is_test: false,
          trigger_input: {},
          output: null,
          error: null,
          cost_usd: 0.004,
          started_at: '2026-11-30T10:00:00.000Z',
          finished_at: '2026-11-30T10:01:00.000Z',
          created_at: '2026-11-30T10:00:00.000Z',
        },
      ],
      10,
      new Date('2026-11-30T10:09:00.000Z').getTime(),
    )
    expect(rows[0]).toMatchObject({
      status: 'succeeded',
      statusLabel: 'Succeeded',
      cost: '$0.004',
      started: '9m ago',
    })
  })
})
