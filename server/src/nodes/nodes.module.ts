import { Module } from '@nestjs/common'

import { CredentialsModule } from '../credentials/credentials.module'
import { KnowledgeModule } from '../knowledge/knowledge.module'
import { CustomToolsModule } from '../tools/tools.module'

import { AgentMemoryService } from './agent-memory.service'
import { AgentNodeExecutor } from './agent-node'
import { AgentToolsService } from './agent-tools.service'
import { ApprovalNodeExecutor } from './approval-node'
import { ConditionNodeExecutor } from './condition-node'
import { HttpNodeExecutor } from './http-node'
import { LlmNodeExecutor } from './llm-node'
import { NodeRegistryService } from './node-registry.service'
import { NotifyNodeExecutor } from './notify-node'
import { TriggerNodeExecutor } from './trigger-node'

@Module({
  imports: [CredentialsModule, CustomToolsModule, KnowledgeModule],
  providers: [
    TriggerNodeExecutor,
    LlmNodeExecutor,
    AgentToolsService,
    AgentMemoryService,
    AgentNodeExecutor,
    ConditionNodeExecutor,
    HttpNodeExecutor,
    ApprovalNodeExecutor,
    NotifyNodeExecutor,
    NodeRegistryService,
  ],
  exports: [
    TriggerNodeExecutor,
    LlmNodeExecutor,
    AgentToolsService,
    AgentMemoryService,
    AgentNodeExecutor,
    ConditionNodeExecutor,
    HttpNodeExecutor,
    ApprovalNodeExecutor,
    NotifyNodeExecutor,
    NodeRegistryService,
  ],
})
export class NodesModule {}
