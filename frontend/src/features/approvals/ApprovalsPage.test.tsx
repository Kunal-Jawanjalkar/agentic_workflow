import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import * as approvalsApi from '@/features/approvals/api'
import { createQueryWrapper } from '@/test/test-utils'

import { ApprovalsPage } from './ApprovalsPage'

vi.mock('@/features/approvals/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/approvals/api')>()
  return {
    ...actual,
    listApprovals: vi.fn(),
    decideApproval: vi.fn(),
  }
})

function renderPage() {
  const Wrapper = createQueryWrapper()
  return render(
    <MemoryRouter>
      <Wrapper>
        <ApprovalsPage />
      </Wrapper>
    </MemoryRouter>,
  )
}

describe('ApprovalsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renders pending approvals and lets reviewer approve with a comment', async () => {
    const user = userEvent.setup()
    vi.mocked(approvalsApi.listApprovals).mockResolvedValue({
      pending_count: 1,
      approvals: [
        {
          id: 'apr-1',
          workflow_id: 'wf-1',
          workflow_name: 'Refund Approval Flow',
          workflow_version_id: 'ver-1',
          run_id: '11111111-1111-4111-8111-111111111111',
          node_run_id: 'nr-1',
          node_id: 'approval-1',
          message: 'Approve $120 refund for Alice?',
          assignee: 'finance@company.com',
          status: 'pending',
          decision_comment: null,
          decided_by: null,
          payload: { customer: 'Alice', amount: 120 },
          run_status: 'waiting_approval',
          trigger_type: 'manual',
          is_test: true,
          created_at: '2026-11-29T10:00:00.000Z',
          decided_at: null,
        },
      ],
    })
    vi.mocked(approvalsApi.decideApproval).mockResolvedValue({
      id: 'apr-1',
      workflow_id: 'wf-1',
      workflow_name: 'Refund Approval Flow',
      workflow_version_id: 'ver-1',
      run_id: '11111111-1111-4111-8111-111111111111',
      node_run_id: 'nr-1',
      node_id: 'approval-1',
      message: 'Approve $120 refund for Alice?',
      assignee: 'finance@company.com',
      status: 'approved',
      decision_comment: 'Verified invoice',
      decided_by: 'user@company.com',
      payload: { customer: 'Alice', amount: 120 },
      run_status: 'running',
      trigger_type: 'manual',
      is_test: true,
      created_at: '2026-11-29T10:00:00.000Z',
      decided_at: '2026-11-29T10:01:00.000Z',
    })

    renderPage()

    expect(await screen.findByRole('heading', { name: 'Refund Approval Flow' })).toBeInTheDocument()
    expect(screen.getAllByText('Approve $120 refund for Alice?').length).toBeGreaterThan(0)
    expect(screen.getAllByText(/finance@company.com/).length).toBeGreaterThan(0)

    await user.type(screen.getByLabelText('Decision comment'), 'Verified invoice')
    await user.click(screen.getByRole('button', { name: /Approve & Resume/i }))

    expect(approvalsApi.decideApproval).toHaveBeenCalledWith('apr-1', {
      decision: 'approved',
      comment: 'Verified invoice',
    })
  })
})
