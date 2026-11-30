import { Module } from '@nestjs/common'

import { AuthModule } from '../auth/auth.module'
import { EngineModule } from '../engine/engine.module'

import { ApprovalsController } from './approvals.controller'
import { ApprovalsService } from './approvals.service'

@Module({
  imports: [AuthModule, EngineModule],
  controllers: [ApprovalsController],
  providers: [ApprovalsService],
  exports: [ApprovalsService],
})
export class ApprovalsModule {}
