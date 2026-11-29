import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import * as runsApi from '@/features/runs/api'
import { createQueryWrapper } from '@/test/test-utils'

import { WorkflowRunsDrawer } from './WorkflowRunsDrawer'

vi.mock('@/features/runs/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/runs/api')>()
  return {
    ...actual,
    fetchRun: vi.fn(),
  }
})

describe('WorkflowRunsDrawer', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renders workflow runs list, selects a run, and displays live node executions', async () => {
    const user = userEvent.setup()
    const onSelectRun = vi.fn()
    const onClose = vi.fn()
    const onRunTest = vi.fn()

    const runs: runsApi.WorkflowRunRecord[] = [
      {
        id: '11111111-1111-4111-8111-111111111111',
        workflow_id: 'wf-1',
        workflow_version_id: 'ver-1',
        workflow_name: 'Weather Agent',
        status: 'completed',
        trigger_type: 'manual',
        is_test: true,
        trigger_input: {},
        output: { text: 'Done' },
        error: null,
        started_at: '2026-11-29T10:00:00.000Z',
        finished_at: '2026-11-29T10:00:02.000Z',
        created_at: '2026-11-29T10:00:00.000Z',
      },
      {
        id: '22222222-2222-4222-8222-222222222222',
        workflow_id: 'wf-1',
        workflow_version_id: 'ver-1',
        workflow_name: 'Weather Agent',
        status: 'failed',
        trigger_type: 'webhook',
        is_test: false,
        trigger_input: {},
        output: null,
        error: 'Timeout',
        started_at: '2026-11-29T09:00:00.000Z',
        finished_at: '2026-11-29T09:00:05.000Z',
        created_at: '2026-11-29T09:00:00.000Z',
      },
    ]

    vi.mocked(runsApi.fetchRun).mockResolvedValue({
      ...runs[0]!,
      node_runs: [
        {
          id: 'nr-1',
          run_id: runs[0]!.id,
          node_id: 'agent-1',
          node_type: 'agent',
          status: 'completed',
          input: {},
          output: { text: '24C and sunny' },
          error: null,
          attempt: 1,
          started_at: '2026-11-29T10:00:01.000Z',
          finished_at: '2026-11-29T10:00:02.000Z',
          created_at: '2026-11-29T10:00:01.000Z',
        },
      ],
    })

    const Wrapper = createQueryWrapper()
    render(
      <Wrapper>
        <WorkflowRunsDrawer
          runs={runs}
          isRunsLoading={false}
          isRunsError={false}
          selectedRunId={null}
          onSelectRun={onSelectRun}
          streamStatus="live"
          onClose={onClose}
          onRunTest={onRunTest}
        />
      </Wrapper>,
    )

    expect(screen.getByText('Workflow Runs')).toBeInTheDocument()
    expect(screen.getByText('Live')).toBeInTheDocument()
    expect(await screen.findByText(/24C and sunny/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /22222222/i }))
    expect(onSelectRun).toHaveBeenCalledWith('22222222-2222-4222-8222-222222222222')

    await user.click(screen.getByRole('button', { name: 'Run test' }))
    expect(onRunTest).toHaveBeenCalledTimes(1)

    await user.click(screen.getByRole('button', { name: 'Close runs panel' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('supports resizing vertically via drag handle and keyboard arrows', async () => {
    const user = userEvent.setup()
    vi.mocked(runsApi.fetchRun).mockResolvedValue({
      id: 'run-1',
      workflow_id: 'wf-1',
      workflow_version_id: 'ver-1',
      status: 'completed',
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

    const Wrapper = createQueryWrapper()
    render(
      <Wrapper>
        <WorkflowRunsDrawer
          runs={[]}
          isRunsLoading={false}
          isRunsError={false}
          selectedRunId={null}
          onSelectRun={vi.fn()}
          streamStatus="live"
          onClose={vi.fn()}
        />
      </Wrapper>,
    )

    const drawer = screen.getByRole('region', { name: 'Workflow runs' })
    const handle = screen.getByRole('separator', { name: 'Resize workflow runs panel' })

    expect(drawer).toHaveStyle({ height: '288px' })

    fireEvent.pointerDown(handle, { button: 0, pointerType: 'mouse', clientY: 500 })
    fireEvent.pointerMove(window, { clientY: 420 })
    fireEvent.pointerUp(window)
    expect(drawer).toHaveStyle({ height: '368px' })

    handle.focus()
    await user.keyboard('{ArrowDown}')
    expect(drawer).toHaveStyle({ height: '344px' })

    fireEvent.doubleClick(handle)
    expect(drawer).toHaveStyle({ height: '288px' })
  })
})
