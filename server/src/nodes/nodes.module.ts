import { Module } from '@nestjs/common'

import { CredentialsModule } from '../credentials/credentials.module'
import { KnowledgeModule } from '../knowledge/knowledge.module'
import { CustomToolsModule } from '../tools/tools.module'

import { AgentMemoryService } from './agent-memory.service'
import { AgentNodeExecutor } from './agent-node'
import { AgentToolsService } from './agent-tools.service'
import { LlmNodeExecutor } from './llm-node'
import { NodeRegistryService } from './node-registry.service'
import { TriggerNodeExecutor } from './trigger-node'

@Module({
  imports: [CredentialsModule, CustomToolsModule, KnowledgeModule],
  providers: [
    TriggerNodeExecutor,
    LlmNodeExecutor,
    AgentToolsService,
    AgentMemoryService,
    AgentNodeExecutor,
    NodeRegistryService,
  ],
  exports: [
    TriggerNodeExecutor,
    LlmNodeExecutor,
    AgentToolsService,
    AgentMemoryService,
    AgentNodeExecutor,
    NodeRegistryService,
  ],
})
export class NodesModule {}
