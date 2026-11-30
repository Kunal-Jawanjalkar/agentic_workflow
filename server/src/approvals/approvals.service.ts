import { HttpStatus, Injectable, Optional } from '@nestjs/common'

import { HttpDetailException } from '../common/http-detail.exception'
import { RunEventsService } from '../engine/run-events.service'
import { serializeNodeRun, serializeWorkflowRun } from '../engine/run-events.types'
import {
  areIncomingParentsCompleted,
  findNextNodeIds,
  parseWorkflowGraph,
} from '../engine/workflow-graph.helpers'
import { WorkflowQueueService } from '../engine/workflow-queue.service'
import { Prisma } from '../generated/prisma/client'
import { PrismaService } from '../prisma/prisma.service'

import { ApprovalDecisionDto } from './approvals.dto'

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

@Injectable()
export class ApprovalsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly workflowQueue: WorkflowQueueService,
    @Optional() private readonly runEvents?: RunEventsService,
  ) {}

  async listForOwner(ownerId: string, status?: string) {
    const normalizedStatus = status?.trim().toLowerCase()
    const statusFilter =
      normalizedStatus && normalizedStatus !== 'all' ? normalizedStatus : undefined

    const [approvals, pendingCount] = await Promise.all([
      this.prisma.approvalRequest.findMany({
        where: {
          owner_id: ownerId,
          ...(statusFilter ? { status: statusFilter } : {}),
        },
        orderBy: { created_at: 'desc' },
        take: 100,
        include: {
          workflow: { select: { name: true } },
          run: { select: { status: true, trigger_type: true, is_test: true } },
        },
      }),
      this.prisma.approvalRequest.count({
        where: { owner_id: ownerId, status: 'pending' },
      }),
    ])

    return {
      approvals: approvals.map((item) => this.serializeApproval(item)),
      pending_count: pendingCount,
    }
  }

  async getForOwner(ownerId: string, approvalId: string) {
    const item = await this.prisma.approvalRequest.findFirst({
      where: { id: approvalId, owner_id: ownerId },
      include: {
        workflow: { select: { name: true } },
        run: { select: { status: true, trigger_type: true, is_test: true } },
      },
    })
    if (!item) {
      throw new HttpDetailException(HttpStatus.NOT_FOUND, 'Approval request not found')
    }
    return this.serializeApproval(item)
  }

  async decideForOwner(
    ownerId: string,
    decidedBy: string,
    approvalId: string,
    body: ApprovalDecisionDto,
  ) {
    const existing = await this.prisma.approvalRequest.findFirst({
      where: { id: approvalId, owner_id: ownerId },
      include: {
        workflow: { select: { name: true } },
        run: { select: { status: true, trigger_type: true, is_test: true } },
      },
    })
    if (!existing) {
      throw new HttpDetailException(HttpStatus.NOT_FOUND, 'Approval request not found')
    }

    const now = new Date()
    const comment = body.comment?.trim() || null
    const claim = await this.prisma.approvalRequest.updateMany({
      where: { id: existing.id, owner_id: ownerId, status: 'pending' },
      data: {
        status: body.decision,
        decision_comment: comment,
        decided_by: decidedBy,
        decided_at: now,
      },
    })
    if (claim.count === 0) {
      throw new HttpDetailException(
        HttpStatus.CONFLICT,
        'Approval request has already been decided',
      )
    }

    const payloadObj = isPlainObject(existing.payload) ? existing.payload : {}

    if (body.decision === 'rejected') {
      const rejectionReason = comment
        ? `Rejected at ${existing.node_id}: ${comment}`
        : `Rejected by reviewer at ${existing.node_id}`

      const updatedNodeRun = await this.prisma.nodeRun.update({
        where: { id: existing.node_run_id },
        data: {
          status: 'failed',
          error: rejectionReason,
          output: {
            approved: false,
            decision: 'rejected',
            comment,
            decided_by: decidedBy,
            decided_at: now.toISOString(),
          } as Prisma.InputJsonValue,
          finished_at: now,
        },
      })
      await this.runEvents?.publish({
        type: 'node_run.upserted',
        ownerId,
        workflowId: existing.workflow_id,
        runId: existing.run_id,
        nodeRun: serializeNodeRun(updatedNodeRun),
      })

      const updatedRun = await this.prisma.workflowRun.update({
        where: { id: existing.run_id },
        data: {
          status: 'failed',
          error: rejectionReason,
          finished_at: now,
        },
      })
      await this.runEvents?.publish({
        type: 'run.upserted',
        ownerId,
        workflowId: existing.workflow_id,
        run: serializeWorkflowRun(updatedRun, existing.workflow.name),
      })

      return this.getForOwner(ownerId, existing.id)
    }

    // Approved: complete the paused nodeRun and resume downstream DAG nodes.
    const approvalOutput = {
      ...payloadObj,
      approved: true,
      decision: 'approved',
      comment,
      decided_by: decidedBy,
      decided_at: now.toISOString(),
    }

    const completedNodeRun = await this.prisma.nodeRun.update({
      where: { id: existing.node_run_id },
      data: {
        status: 'completed',
        output: approvalOutput as Prisma.InputJsonValue,
        finished_at: now,
      },
    })
    await this.runEvents?.publish({
      type: 'node_run.upserted',
      ownerId,
      workflowId: existing.workflow_id,
      runId: existing.run_id,
      nodeRun: serializeNodeRun(completedNodeRun),
    })

    const version = await this.prisma.workflowVersion.findUnique({
      where: { id: existing.workflow_version_id },
    })
    const completedRuns = await this.prisma.nodeRun.findMany({
      where: { run_id: existing.run_id, status: 'completed' },
      select: { node_id: true },
    })
    const completedNodeIds = new Set(completedRuns.map((row) => row.node_id))
    completedNodeIds.add(existing.node_id)

    let enqueuedNext = false
    if (version && version.workflow_id === existing.workflow_id) {
      const graph = parseWorkflowGraph(version.graph)
      const nextIds = findNextNodeIds({
        nodeId: existing.node_id,
        outputHandle: 'default',
        graph,
      })

      for (const nextId of nextIds) {
        if (
          areIncomingParentsCompleted({
            nodeId: nextId,
            graph,
            completedNodeIds,
          })
        ) {
          await this.workflowQueue.enqueueNode({
            runId: existing.run_id,
            ownerId,
            workflowId: existing.workflow_id,
            workflowVersionId: existing.workflow_version_id,
            nodeId: nextId,
          })
          enqueuedNext = true
        }
      }
    }

    if (enqueuedNext) {
      const resumedRun = await this.prisma.workflowRun.update({
        where: { id: existing.run_id },
        data: { status: 'running' },
      })
      await this.runEvents?.publish({
        type: 'run.upserted',
        ownerId,
        workflowId: existing.workflow_id,
        run: serializeWorkflowRun(resumedRun, existing.workflow.name),
      })
    } else {
      const activeCount = await this.prisma.nodeRun.count({
        where: {
          run_id: existing.run_id,
          status: { in: ['running', 'waiting_approval'] },
        },
      })
      if (activeCount === 0) {
        const finishedRun = await this.prisma.workflowRun.update({
          where: { id: existing.run_id },
          data: {
            status: 'completed',
            output: approvalOutput as Prisma.InputJsonValue,
            finished_at: now,
          },
        })
        await this.runEvents?.publish({
          type: 'run.upserted',
          ownerId,
          workflowId: existing.workflow_id,
          run: serializeWorkflowRun(finishedRun, existing.workflow.name),
        })
      }
    }

    return this.getForOwner(ownerId, existing.id)
  }

  private serializeApproval(item: {
    id: string
    workflow_id: string
    workflow_version_id: string
    run_id: string
    node_run_id: string
    node_id: string
    message: string
    assignee: string | null
    status: string
    decision_comment: string | null
    decided_by: string | null
    payload: Prisma.JsonValue
    created_at: Date
    decided_at: Date | null
    workflow: { name: string }
    run: { status: string; trigger_type: string; is_test: boolean }
  }) {
    return {
      id: item.id,
      workflow_id: item.workflow_id,
      workflow_name: item.workflow.name,
      workflow_version_id: item.workflow_version_id,
      run_id: item.run_id,
      node_run_id: item.node_run_id,
      node_id: item.node_id,
      message: item.message,
      assignee: item.assignee,
      status: item.status,
      decision_comment: item.decision_comment,
      decided_by: item.decided_by,
      payload: item.payload,
      run_status: item.run.status,
      trigger_type: item.run.trigger_type,
      is_test: item.run.is_test,
      created_at: item.created_at.toISOString(),
      decided_at: item.decided_at?.toISOString() ?? null,
    }
  }
}
