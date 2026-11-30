import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common'

import { CookieAuthGuard } from '../auth/cookie-auth.guard'
import { CurrentUser } from '../auth/current-user.decorator'
import { UserPublicDto } from '../auth/auth.types'

import { ApprovalDecisionDto } from './approvals.dto'
import { ApprovalsService } from './approvals.service'

@Controller('api/v1/approvals')
@UseGuards(CookieAuthGuard)
export class ApprovalsController {
  constructor(private readonly approvalsService: ApprovalsService) {}

  @Get()
  list(@CurrentUser() user: UserPublicDto, @Query('status') status?: string) {
    return this.approvalsService.listForOwner(user.id, status)
  }

  @Get(':approvalId')
  get(
    @CurrentUser() user: UserPublicDto,
    @Param('approvalId', ParseUUIDPipe) approvalId: string,
  ) {
    return this.approvalsService.getForOwner(user.id, approvalId)
  }

  @Post(':approvalId/decision')
  @HttpCode(HttpStatus.OK)
  decide(
    @CurrentUser() user: UserPublicDto,
    @Param('approvalId', ParseUUIDPipe) approvalId: string,
    @Body() body: ApprovalDecisionDto,
  ) {
    return this.approvalsService.decideForOwner(user.id, user.email, approvalId, body)
  }
}
