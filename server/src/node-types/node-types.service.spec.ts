import { Test, TestingModule } from '@nestjs/testing'

import { CredentialsService } from '../credentials/credentials.service'
import { AgentNodeExecutor } from '../nodes/agent-node'
import { AgentToolsService } from '../nodes/agent-tools.service'
import { ApprovalNodeExecutor } from '../nodes/approval-node'
import { ConditionNodeExecutor } from '../nodes/condition-node'
import { HttpNodeExecutor } from '../nodes/http-node'
import { LlmNodeExecutor } from '../nodes/llm-node'
import { NodeRegistryService } from '../nodes/node-registry.service'
import { NotifyNodeExecutor } from '../nodes/notify-node'
import { TriggerNodeExecutor } from '../nodes/trigger-node'
import { PrismaService } from '../prisma/prisma.service'

import { NodeTypesService } from './node-types.service'

describe('NodeTypesService', () => {
  let service: NodeTypesService

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        NodeTypesService,
        NodeRegistryService,
        TriggerNodeExecutor,
        LlmNodeExecutor,
        AgentToolsService,
        AgentNodeExecutor,
        ConditionNodeExecutor,
        HttpNodeExecutor,
        ApprovalNodeExecutor,
        NotifyNodeExecutor,
        { provide: CredentialsService, useValue: {} },
        { provide: PrismaService, useValue: {} },
      ],
    }).compile()

    service = module.get<NodeTypesService>(NodeTypesService)
  })

  it('returns node_types starting with the code-registered trigger descriptor', () => {
    const { node_types } = service.list()
    const trigger = node_types.find((node) => node.type === 'trigger')

    expect(trigger).toBeDefined()
    expect(trigger?.config_schema).toMatchObject({
      properties: {
        trigger_type: {
          type: 'string',
          enum: ['manual', 'webhook', 'scheduler'],
          default: 'manual',
        },
      },
    })
  })
})
