import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common'

import { CookieAuthGuard } from '../auth/cookie-auth.guard'
import { CurrentUser } from '../auth/current-user.decorator'
import { UserPublicDto } from '../auth/auth.types'

import {
  CreateKnowledgeBaseDto,
  IngestDocumentDto,
  SearchKnowledgeDto,
} from './knowledge.dto'
import { KnowledgeService } from './knowledge.service'

@Controller('api/v1/knowledge-bases')
@UseGuards(CookieAuthGuard)
export class KnowledgeController {
  constructor(private readonly knowledgeService: KnowledgeService) {}

  @Get()
  list(@CurrentUser() user: UserPublicDto) {
    return this.knowledgeService.listForOwner(user.id)
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  create(@CurrentUser() user: UserPublicDto, @Body() body: CreateKnowledgeBaseDto) {
    return this.knowledgeService.createForOwner(user.id, body)
  }

  @Get(':kbId')
  get(
    @CurrentUser() user: UserPublicDto,
    @Param('kbId', ParseUUIDPipe) kbId: string,
  ) {
    return this.knowledgeService.getForOwner(user.id, kbId)
  }

  @Delete(':kbId')
  @HttpCode(HttpStatus.NO_CONTENT)
  delete(
    @CurrentUser() user: UserPublicDto,
    @Param('kbId', ParseUUIDPipe) kbId: string,
  ) {
    return this.knowledgeService.deleteForOwner(user.id, kbId)
  }

  @Post(':kbId/documents')
  @HttpCode(HttpStatus.ACCEPTED)
  ingest(
    @CurrentUser() user: UserPublicDto,
    @Param('kbId', ParseUUIDPipe) kbId: string,
    @Body() body: IngestDocumentDto,
  ) {
    return this.knowledgeService.ingestDocument(user.id, kbId, body)
  }

  @Delete(':kbId/documents/:docId')
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteDocument(
    @CurrentUser() user: UserPublicDto,
    @Param('kbId', ParseUUIDPipe) kbId: string,
    @Param('docId', ParseUUIDPipe) docId: string,
  ) {
    return this.knowledgeService.deleteDocument(user.id, kbId, docId)
  }

  @Post(':kbId/search')
  @HttpCode(HttpStatus.OK)
  async search(
    @CurrentUser() user: UserPublicDto,
    @Param('kbId', ParseUUIDPipe) kbId: string,
    @Body() body: SearchKnowledgeDto,
  ) {
    const hits = await this.knowledgeService.searchKnowledgeBases(
      user.id,
      [kbId],
      body.query,
      body.top_k,
    )
    return { hits }
  }
}
