import { AIMessage, HumanMessage } from '@langchain/core/messages'

import { PrismaService } from '../prisma/prisma.service'

import { AgentMemoryService } from './agent-memory.service'

describe('AgentMemoryService', () => {
  const prisma = {
    agentMemoryMessage: {
      findMany: jest.fn(),
      createMany: jest.fn(),
      deleteMany: jest.fn(),
    },
  }

  let service: AgentMemoryService

  beforeEach(() => {
    jest.clearAllMocks()
    service = new AgentMemoryService(prisma as unknown as PrismaService)
  })

  it('loads recent messages in chronological order clamped to MAX_AGENT_MEMORY_WINDOW', async () => {
    prisma.agentMemoryMessage.findMany.mockResolvedValue([
      { role: 'ai', content: 'Your favorite color is blue.' },
      { role: 'human', content: 'Remember my favorite color is blue.' },
    ])

    const messages = await service.loadHistory({
      ownerId: 'user-1',
      workflowId: 'wf-1',
      nodeId: 'agent-1',
      sessionId: 'chat-42',
      windowSize: 100,
    })

    expect(prisma.agentMemoryMessage.findMany).toHaveBeenCalledWith({
      where: {
        owner_id: 'user-1',
        workflow_id: 'wf-1',
        node_id: 'agent-1',
        session_id: 'chat-42',
      },
      orderBy: { created_at: 'desc' },
      take: 100,
    })
    expect(messages).toHaveLength(2)
    expect(messages[0]).toBeInstanceOf(HumanMessage)
    expect(messages[0].content).toBe('Remember my favorite color is blue.')
    expect(messages[1]).toBeInstanceOf(AIMessage)
    expect(messages[1].content).toBe('Your favorite color is blue.')
  })

  it('appends human and ai turns in order', async () => {
    await service.appendTurn({
      ownerId: 'user-1',
      workflowId: 'wf-1',
      nodeId: 'agent-1',
      sessionId: 'default',
      humanContent: 'Hi',
      aiContent: 'Hello!',
    })

    expect(prisma.agentMemoryMessage.createMany).toHaveBeenCalledTimes(1)
    const callArg = prisma.agentMemoryMessage.createMany.mock.calls[0][0]
    expect(callArg.data).toHaveLength(2)
    expect(callArg.data[0]).toMatchObject({ role: 'human', content: 'Hi', session_id: 'default' })
    expect(callArg.data[1]).toMatchObject({ role: 'ai', content: 'Hello!', session_id: 'default' })
  })

  it('clears workflow session memory scoped by owner', async () => {
    prisma.agentMemoryMessage.deleteMany.mockResolvedValue({ count: 4 })

    const res = await service.clearForWorkflow('user-1', 'wf-1', 'chat-42')
    expect(prisma.agentMemoryMessage.deleteMany).toHaveBeenCalledWith({
      where: {
        owner_id: 'user-1',
        workflow_id: 'wf-1',
        session_id: 'chat-42',
      },
    })
    expect(res).toEqual({ deleted: 4 })
  })
})
