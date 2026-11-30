import { HttpStatus, Injectable, Optional } from '@nestjs/common'

import { HttpDetailException } from '../common/http-detail.exception'
import { Prisma } from '../generated/prisma/client'
import { PrismaService } from '../prisma/prisma.service'

import { interpolatePrompt, isPlainObject } from './llm-shared'
import {
  NodeExecutionContext,
  NodeExecutionResult,
  NodeExecutor,
  NodeTypeDescriptor,
} from './node.types'

export const DEFAULT_APPROVAL_MESSAGE = 'Approval required to continue'

export interface ApprovalNodeConfig {
  message: string
  assignee: string | null
}

@Injectable()
export class ApprovalNodeExecutor implements NodeExecutor<ApprovalNodeConfig> {
  readonly descriptor: NodeTypeDescriptor = {
    type: 'approval',
    version: 1,
    label: 'Approval',
    category: 'human',
    icon: 'user-check',
    outputs: ['default'],
    config_schema: {
      properties: {
        message: { type: 'string', default: DEFAULT_APPROVAL_MESSAGE },
        assignee: { type: 'string', nullable: true, default: null },
      },
    },
  }

  constructor(@Optional() private readonly prisma?: PrismaService) {}

  validateConfig(config: unknown): ApprovalNodeConfig {
    if (!isPlainObject(config)) {
      throw new HttpDetailException(HttpStatus.BAD_REQUEST, 'Approval config must be an object')
    }

    const rawMessage = typeof config.message === 'string' ? config.message.trim() : ''
    const message = rawMessage || DEFAULT_APPROVAL_MESSAGE

    let assignee: string | null = null
    if (config.assignee !== undefined && config.assignee !== null) {
      if (typeof config.assignee !== 'string') {
        throw new HttpDetailException(
          HttpStatus.BAD_REQUEST,
          'Approval config "assignee" must be a string or null',
        )
      }
      const trimmed = config.assignee.trim()
      assignee = trimmed.length > 0 ? trimmed : null
    }

    return { message, assignee }
  }

  async execute(
    config: ApprovalNodeConfig,
    ctx: NodeExecutionContext,
  ): Promise<NodeExecutionResult> {
    const validated = this.validateConfig(config)
    const input = isPlainObject(ctx.input) ? ctx.input : {}
    const renderedMessage = interpolatePrompt(validated.message, input).trim() || DEFAULT_APPROVAL_MESSAGE

    let approvalId: string | null = null
    if (this.prisma && ctx.nodeRunId) {
      const approval = await this.prisma.approvalRequest.create({
        data: {
          owner_id: ctx.ownerId,
          workflow_id: ctx.workflowId,
          workflow_version_id: ctx.workflowVersionId ?? ctx.workflowId,
          run_id: ctx.executionId,
          node_run_id: ctx.nodeRunId,
          node_id: ctx.nodeId,
          message: renderedMessage,
          assignee: validated.assignee,
          status: 'pending',
          payload: input as Prisma.InputJsonValue,
        },
      })
      approvalId = approval.id
    }

    return {
      output: {
        status: 'waiting_approval',
        approval_id: approvalId,
        message: renderedMessage,
        assignee: validated.assignee,
      },
      outputHandle: 'default',
      status: 'waiting_approval',
    }
  }
}
