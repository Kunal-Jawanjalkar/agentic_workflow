import { Module } from '@nestjs/common'

import { AuthModule } from '../auth/auth.module'

import { CustomToolsController } from './tools.controller'
import { CustomToolsService } from './tools.service'

@Module({
  imports: [AuthModule],
  controllers: [CustomToolsController],
  providers: [CustomToolsService],
  exports: [CustomToolsService],
})
export class CustomToolsModule {}
