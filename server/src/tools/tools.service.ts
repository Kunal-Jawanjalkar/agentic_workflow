import { HttpStatus, Injectable } from '@nestjs/common'

import { HttpDetailException } from '../common/http-detail.exception'
import { validatePublicHttpUrl } from '../common/public-http'
import { Prisma } from '../generated/prisma/client'
import { PrismaService } from '../prisma/prisma.service'

import { CreateCustomToolDto, UpdateCustomToolDto } from './tools.dto'

function normalizeInputSchema(schema: Record<string, unknown> | undefined): Record<string, unknown> {
  const properties =
    schema && typeof schema.properties === 'object' && schema.properties !== null
      ? schema.properties
      : {}
  const required = Array.isArray(schema?.required)
    ? schema.required.filter((item): item is string => typeof item === 'string')
    : undefined

  return {
    type: 'object',
    properties,
    ...(required && required.length > 0 ? { required } : {}),
    additionalProperties: false,
  }
}

function validateUrlTemplate(urlTemplate: string): void {
  const substituted = urlTemplate.replace(/\{\{\s*[^}]+\s*\}\}/g, 'sample')
  try {
    validatePublicHttpUrl(substituted)
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Invalid tool URL'
    throw new HttpDetailException(HttpStatus.BAD_REQUEST, message)
  }
}

@Injectable()
export class CustomToolsService {
  constructor(private readonly prisma: PrismaService) {}

  async listForOwner(ownerId: string) {
    const tools = await this.prisma.customTool.findMany({
      where: { owner_id: ownerId },
      orderBy: { created_at: 'desc' },
    })
    return { tools: tools.map((tool) => this.serialize(tool)) }
  }

  async findManyByIdsForOwner(ownerId: string, toolIds: string[]) {
    if (toolIds.length === 0) {
      return []
    }
    return this.prisma.customTool.findMany({
      where: {
        owner_id: ownerId,
        id: { in: toolIds },
      },
    })
  }

  async createForOwner(ownerId: string, body: CreateCustomToolDto) {
    validateUrlTemplate(body.config.url)
    const inputSchema = normalizeInputSchema(body.input_schema)
    try {
      const created = await this.prisma.customTool.create({
        data: {
          owner_id: ownerId,
          name: body.name.trim(),
          description: body.description.trim(),
          kind: 'http',
          input_schema: inputSchema as Prisma.InputJsonValue,
          config: body.config as unknown as Prisma.InputJsonValue,
        },
      })
      return this.serialize(created)
    } catch (error) {
      this.throwIfConflict(error)
      throw error
    }
  }

  async updateForOwner(ownerId: string, toolId: string, body: UpdateCustomToolDto) {
    const existing = await this.prisma.customTool.findFirst({
      where: { id: toolId, owner_id: ownerId },
    })
    if (!existing) {
      throw new HttpDetailException(HttpStatus.NOT_FOUND, 'Custom tool not found')
    }

    if (body.config?.url) {
      validateUrlTemplate(body.config.url)
    }

    try {
      const updated = await this.prisma.customTool.update({
        where: { id: existing.id },
        data: {
          ...(body.name !== undefined ? { name: body.name.trim() } : {}),
          ...(body.description !== undefined ? { description: body.description.trim() } : {}),
          ...(body.input_schema !== undefined
            ? { input_schema: normalizeInputSchema(body.input_schema) as Prisma.InputJsonValue }
            : {}),
          ...(body.config !== undefined
            ? { config: body.config as unknown as Prisma.InputJsonValue }
            : {}),
        },
      })
      return this.serialize(updated)
    } catch (error) {
      this.throwIfConflict(error)
      throw error
    }
  }

  async deleteForOwner(ownerId: string, toolId: string): Promise<void> {
    const deleted = await this.prisma.customTool.deleteMany({
      where: { id: toolId, owner_id: ownerId },
    })
    if (deleted.count === 0) {
      throw new HttpDetailException(HttpStatus.NOT_FOUND, 'Custom tool not found')
    }
  }

  private serialize(tool: {
    id: string
    name: string
    description: string
    kind: string
    input_schema: Prisma.JsonValue
    config: Prisma.JsonValue
    created_at: Date
    updated_at: Date
  }) {
    return {
      id: tool.id,
      name: tool.name,
      description: tool.description,
      kind: tool.kind,
      input_schema: tool.input_schema,
      config: tool.config,
      created_at: tool.created_at.toISOString(),
      updated_at: tool.updated_at.toISOString(),
    }
  }

  private throwIfConflict(error: unknown): void {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new HttpDetailException(HttpStatus.CONFLICT, 'A custom tool with this name already exists')
    }
  }
}
