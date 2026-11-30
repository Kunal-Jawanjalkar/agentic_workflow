import { Test, TestingModule } from '@nestjs/testing'

import { HttpDetailException } from '../common/http-detail.exception'
import { CredentialsService } from '../credentials/credentials.service'
import { PrismaService } from '../prisma/prisma.service'

import { AgentNodeExecutor } from './agent-node'
import { AgentToolsService } from './agent-tools.service'
import { ApprovalNodeExecutor } from './approval-node'
import { ConditionNodeExecutor } from './condition-node'
import { HttpNodeExecutor } from './http-node'
import { LlmNodeExecutor } from './llm-node'
import { NodeRegistryService } from './node-registry.service'
import { NotifyNodeExecutor } from './notify-node'
import { TriggerNodeExecutor } from './trigger-node'

describe('NodeRegistryService', () => {
  let registry: NodeRegistryService

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TriggerNodeExecutor,
        LlmNodeExecutor,
        AgentToolsService,
        AgentNodeExecutor,
        ConditionNodeExecutor,
        HttpNodeExecutor,
        ApprovalNodeExecutor,
        NotifyNodeExecutor,
        NodeRegistryService,
        { provide: CredentialsService, useValue: {} },
        { provide: PrismaService, useValue: {} },
      ],
    }).compile()

    registry = module.get<NodeRegistryService>(NodeRegistryService)
  })

  it('registers all 7 node executors and lists all node descriptors', () => {
    const descriptors = registry.listDescriptors()

    expect(descriptors.map((item) => item.type)).toEqual([
      'trigger',
      'llm',
      'agent',
      'condition',
      'http',
      'approval',
      'notify',
    ])
  })

  it('resolves registered executors and rejects unsupported ones', () => {
    expect(registry.hasExecutor('trigger', 1)).toBe(true)
    expect(registry.getExecutor('trigger', 1)).toBeInstanceOf(TriggerNodeExecutor)
    expect(registry.hasExecutor('llm', 1)).toBe(true)
    expect(registry.getExecutor('llm', 1)).toBeInstanceOf(LlmNodeExecutor)
    expect(registry.hasExecutor('agent', 1)).toBe(true)
    expect(registry.getExecutor('agent', 1)).toBeInstanceOf(AgentNodeExecutor)
    expect(registry.hasExecutor('condition', 1)).toBe(true)
    expect(registry.getExecutor('condition', 1)).toBeInstanceOf(ConditionNodeExecutor)
    expect(registry.hasExecutor('http', 1)).toBe(true)
    expect(registry.getExecutor('http', 1)).toBeInstanceOf(HttpNodeExecutor)
    expect(registry.hasExecutor('approval', 1)).toBe(true)
    expect(registry.getExecutor('approval', 1)).toBeInstanceOf(ApprovalNodeExecutor)
    expect(registry.hasExecutor('notify', 1)).toBe(true)
    expect(registry.getExecutor('notify', 1)).toBeInstanceOf(NotifyNodeExecutor)
    expect(() => registry.getExecutorOrThrow('unknown', 1)).toThrow(HttpDetailException)
  })
})
