import { BullModule } from '@nestjs/bullmq'
import { Module } from '@nestjs/common'

import { AuthModule } from '../auth/auth.module'
import { CredentialsModule } from '../credentials/credentials.module'

import { KNOWLEDGE_INDEXING_QUEUE } from './knowledge.constants'
import { KnowledgeIndexingProcessor } from './knowledge-indexing.processor'
import { KnowledgeController } from './knowledge.controller'
import { KnowledgeService } from './knowledge.service'

const workerEnabled =
  process.env.WORKER_ENABLED !== 'false' &&
  process.env.NODE_ENV !== 'test' &&
  process.env.JEST_WORKER_ID === undefined

@Module({
  imports: [
    AuthModule,
    CredentialsModule,
    BullModule.registerQueue({ name: KNOWLEDGE_INDEXING_QUEUE }),
  ],
  controllers: [KnowledgeController],
  providers: [
    KnowledgeService,
    ...(workerEnabled ? [KnowledgeIndexingProcessor] : []),
  ],
  exports: [KnowledgeService],
})
export class KnowledgeModule {}
