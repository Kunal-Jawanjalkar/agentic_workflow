import { HttpDetailException } from '../common/http-detail.exception'
import { RunEventsService } from '../engine/run-events.service'
import { WorkflowQueueService } from '../engine/workflow-queue.service'
import { PrismaService } from '../prisma/prisma.service'

import { ApprovalsService } from './approvals.service'

describe('ApprovalsService', () => {
  const prisma = {
    approvalRequest: {
      findMany: jest.fn(),
      count: jest.fn(),
      findFirst: jest.fn(),
      updateMany: jest.fn(),
    },
    nodeRun: {
      update: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
    },
    workflowVersion: {
      findUnique: jest.fn(),
    },
    workflowRun: {
      update: jest.fn(),
    },
  }

  const workflowQueue = { enqueueNode: jest.fn() }
  const runEvents = { publish: jest.fn().mockResolvedValue(undefined) }

  let service: ApprovalsService

  const baseApproval = {
    id: 'apr-1',
    owner_id: 'user-1',
    workflow_id: 'wf-1',
    workflow_version_id: 'ver-1',
    run_id: 'run-1',
    node_run_id: 'nr-1',
    node_id: 'approval-1',
    message: 'Approve refund?',
    assignee: 'ops@example.com',
    status: 'pending',
    decision_comment: null,
    decided_by: null,
    payload: { amount: 99 },
    created_at: new Date('2026-11-29T10:00:00.000Z'),
    decided_at: null,
    workflow: { name: 'Refund Flow' },
    run: { status: 'waiting_approval', trigger_type: 'manual', is_test: true },
  }

  beforeEach(() => {
    jest.clearAllMocks()
    service = new ApprovalsService(
      prisma as unknown as PrismaService,
      workflowQueue as unknown as WorkflowQueueService,
      runEvents as unknown as RunEventsService,
    )
  })

  it('approves a pending request, enqueues downstream nodes, and resumes run', async () => {
    prisma.approvalRequest.findFirst
      .mockResolvedValueOnce(baseApproval)
      .mockResolvedValueOnce({ ...baseApproval, status: 'approved', decided_by: 'k@x.com' })
    prisma.approvalRequest.updateMany.mockResolvedValue({ count: 1 })
    prisma.nodeRun.update.mockResolvedValue({
      id: 'nr-1',
      run_id: 'run-1',
      node_id: 'approval-1',
      node_type: 'approval',
      status: 'completed',
      input: { amount: 99 },
      output: { approved: true },
      error: null,
      attempt: 1,
      started_at: new Date(),
      finished_at: new Date(),
      created_at: new Date(),
    })
    prisma.nodeRun.findMany.mockResolvedValue([{ node_id: 'trigger-1' }])
    prisma.workflowVersion.findUnique.mockResolvedValue({
      id: 'ver-1',
      workflow_id: 'wf-1',
      graph: {
        nodes: [
          { id: 'trigger-1', data: { type: 'trigger' } },
          { id: 'approval-1', data: { type: 'approval' } },
          { id: 'notify-1', data: { type: 'notify' } },
        ],
        edges: [
          { id: 'e1', source: 'trigger-1', target: 'approval-1' },
          { id: 'e2', source: 'approval-1', target: 'notify-1' },
        ],
      },
    })
    prisma.workflowRun.update.mockResolvedValue({
      id: 'run-1',
      workflow_id: 'wf-1',
      workflow_version_id: 'ver-1',
      status: 'running',
      trigger_type: 'manual',
      is_test: true,
      trigger_input: {},
      output: null,
      error: null,
      started_at: new Date(),
      finished_at: null,
      created_at: new Date(),
    })

    const res = await service.decideForOwner('user-1', 'k@x.com', 'apr-1', {
      decision: 'approved',
      comment: 'Looks good',
    })

    expect(res.status).toBe('approved')
    expect(workflowQueue.enqueueNode).toHaveBeenCalledWith({
      runId: 'run-1',
      ownerId: 'user-1',
      workflowId: 'wf-1',
      workflowVersionId: 'ver-1',
      nodeId: 'notify-1',
    })
    expect(prisma.workflowRun.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'run-1' },
        data: { status: 'running' },
      }),
    )
    expect(runEvents.publish).toHaveBeenCalledTimes(2)
  })

  it('rejects a pending request and fails the workflow run without enqueuing downstream nodes', async () => {
    prisma.approvalRequest.findFirst
      .mockResolvedValueOnce(baseApproval)
      .mockResolvedValueOnce({ ...baseApproval, status: 'rejected' })
    prisma.approvalRequest.updateMany.mockResolvedValue({ count: 1 })
    prisma.nodeRun.update.mockResolvedValue({
      id: 'nr-1',
      run_id: 'run-1',
      node_id: 'approval-1',
      node_type: 'approval',
      status: 'failed',
      input: {},
      output: { approved: false },
      error: 'Rejected',
      attempt: 1,
      started_at: new Date(),
      finished_at: new Date(),
      created_at: new Date(),
    })
    prisma.workflowRun.update.mockResolvedValue({
      id: 'run-1',
      workflow_id: 'wf-1',
      workflow_version_id: 'ver-1',
      status: 'failed',
      trigger_type: 'manual',
      is_test: true,
      trigger_input: {},
      output: null,
      error: 'Rejected at approval-1: Budget exceeded',
      started_at: new Date(),
      finished_at: new Date(),
      created_at: new Date(),
    })

    const res = await service.decideForOwner('user-1', 'k@x.com', 'apr-1', {
      decision: 'rejected',
      comment: 'Budget exceeded',
    })

    expect(res.status).toBe('rejected')
    expect(workflowQueue.enqueueNode).not.toHaveBeenCalled()
    expect(prisma.workflowRun.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'failed' }),
      }),
    )
  })

  it('throws 409 Conflict if approval has already been decided', async () => {
    prisma.approvalRequest.findFirst.mockResolvedValue(baseApproval)
    prisma.approvalRequest.updateMany.mockResolvedValue({ count: 0 })

    await expect(
      service.decideForOwner('user-1', 'k@x.com', 'apr-1', { decision: 'approved' }),
    ).rejects.toThrow(HttpDetailException)
  })
})
