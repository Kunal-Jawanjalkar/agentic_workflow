import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common'

import { CookieAuthGuard } from '../auth/cookie-auth.guard'
import { CurrentUser } from '../auth/current-user.decorator'
import { UserPublicDto } from '../auth/auth.types'

import { CreateCustomToolDto, UpdateCustomToolDto } from './tools.dto'
import { CustomToolsService } from './tools.service'

@Controller('api/v1/tools')
@UseGuards(CookieAuthGuard)
export class CustomToolsController {
  constructor(private readonly toolsService: CustomToolsService) {}

  @Get()
  list(@CurrentUser() user: UserPublicDto) {
    return this.toolsService.listForOwner(user.id)
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  create(@CurrentUser() user: UserPublicDto, @Body() body: CreateCustomToolDto) {
    return this.toolsService.createForOwner(user.id, body)
  }

  @Patch(':toolId')
  update(
    @CurrentUser() user: UserPublicDto,
    @Param('toolId', ParseUUIDPipe) toolId: string,
    @Body() body: UpdateCustomToolDto,
  ) {
    return this.toolsService.updateForOwner(user.id, toolId, body)
  }

  @Delete(':toolId')
  @HttpCode(HttpStatus.NO_CONTENT)
  delete(
    @CurrentUser() user: UserPublicDto,
    @Param('toolId', ParseUUIDPipe) toolId: string,
  ) {
    return this.toolsService.deleteForOwner(user.id, toolId)
  }
}
