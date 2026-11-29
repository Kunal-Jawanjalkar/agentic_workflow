import { Module } from '@nestjs/common'

import { AuthModule } from '../auth/auth.module'
import { EngineModule } from '../engine/engine.module'
import { NodesModule } from '../nodes/nodes.module'

import { RunsController } from './runs.controller'
import { RunsService } from './runs.service'
import { RunsWebSocketService } from './runs-ws.service'

@Module({
  imports: [AuthModule, EngineModule, NodesModule],
  controllers: [RunsController],
  providers: [RunsService, RunsWebSocketService],
})
export class RunsModule {}
