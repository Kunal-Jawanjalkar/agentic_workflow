import { AIMessage, BaseMessage, HumanMessage } from '@langchain/core/messages'
import { Injectable } from '@nestjs/common'

import { PrismaService } from '../prisma/prisma.service'

export const DEFAULT_AGENT_MEMORY_WINDOW = 10
export const MAX_AGENT_MEMORY_WINDOW = 50

@Injectable()
export class AgentMemoryService {
  constructor(private readonly prisma: PrismaService) {}

  async loadHistory(params: {
    ownerId: string
    workflowId: string
    nodeId: string
    sessionId: string
    windowSize: number
  }): Promise<BaseMessage[]> {
    const take = Math.max(1, Math.min(MAX_AGENT_MEMORY_WINDOW, params.windowSize)) * 2
    const rows = await this.prisma.agentMemoryMessage.findMany({
      where: {
        owner_id: params.ownerId,
        workflow_id: params.workflowId,
        node_id: params.nodeId,
        session_id: params.sessionId,
      },
      orderBy: { created_at: 'desc' },
      take,
    })

    return rows
      .reverse()
      .map((row) =>
        row.role === 'ai' ? new AIMessage(row.content) : new HumanMessage(row.content),
      )
  }

  async appendTurn(params: {
    ownerId: string
    workflowId: string
    nodeId: string
    sessionId: string
    humanContent: string
    aiContent: string
  }): Promise<void> {
    const now = Date.now()
    await this.prisma.agentMemoryMessage.createMany({
      data: [
        {
          owner_id: params.ownerId,
          workflow_id: params.workflowId,
          node_id: params.nodeId,
          session_id: params.sessionId,
          role: 'human',
          content: params.humanContent,
          created_at: new Date(now),
        },
        {
          owner_id: params.ownerId,
          workflow_id: params.workflowId,
          node_id: params.nodeId,
          session_id: params.sessionId,
          role: 'ai',
          content: params.aiContent,
          created_at: new Date(now + 1),
        },
      ],
    })
  }

  async listForWorkflow(ownerId: string, workflowId: string, sessionId?: string) {
    const messages = await this.prisma.agentMemoryMessage.findMany({
      where: {
        owner_id: ownerId,
        workflow_id: workflowId,
        ...(sessionId ? { session_id: sessionId } : {}),
      },
      orderBy: { created_at: 'asc' },
      take: 200,
    })
    return {
      messages: messages.map((msg) => ({
        id: msg.id,
        node_id: msg.node_id,
        session_id: msg.session_id,
        role: msg.role,
        content: msg.content,
        created_at: msg.created_at.toISOString(),
      })),
    }
  }

  async clearForWorkflow(ownerId: string, workflowId: string, sessionId?: string) {
    const deleted = await this.prisma.agentMemoryMessage.deleteMany({
      where: {
        owner_id: ownerId,
        workflow_id: workflowId,
        ...(sessionId ? { session_id: sessionId } : {}),
      },
    })
    return { deleted: deleted.count }
  }
}
