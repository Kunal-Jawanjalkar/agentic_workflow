import { DynamicStructuredTool } from '@langchain/core/tools'
import { HttpStatus, Injectable, Optional } from '@nestjs/common'

import { HttpDetailException } from '../common/http-detail.exception'
import { validatePublicHttpUrl } from '../common/public-http'
import { CredentialsService } from '../credentials/credentials.service'
import { KnowledgeService } from '../knowledge/knowledge.service'
import { CustomToolsService } from '../tools/tools.service'

import { extractApiKey, interpolatePrompt, isPlainObject } from './llm-shared'

export { validatePublicHttpUrl }

export interface AgentToolStepTrace {
  tool: string
  input: Record<string, unknown>
  outputPreview: string
  durationMs: number
  ok: boolean
}

export const AGENT_TOOL_IDS = ['get_current_time', 'calculator', 'http_request'] as const
export type AgentToolId = (typeof AGENT_TOOL_IDS)[number]

const MAX_TOOL_OUTPUT_CHARS = 4000

function truncateOutput(text: string): string {
  if (text.length <= MAX_TOOL_OUTPUT_CHARS) {
    return text
  }
  return `${text.slice(0, MAX_TOOL_OUTPUT_CHARS)}… [truncated]`
}

function interpolateUrlTemplate(template: string, args: Record<string, unknown>): string {
  return template.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (_match, rawKey: string) => {
    const value = args[rawKey.trim()]
    if (value === undefined || value === null) {
      return ''
    }
    return encodeURIComponent(typeof value === 'object' ? JSON.stringify(value) : String(value))
  })
}

/** Safe recursive-descent arithmetic evaluator supporting +, -, *, /, %, and parentheses. */
export function evaluateArithmetic(expression: string): number {
  const cleaned = expression.trim()
  if (!cleaned || !/^[\d+\-*/().%\s]+$/.test(cleaned)) {
    throw new Error('Expression may only contain numbers, whitespace, parentheses, and + - * / %')
  }

  let pos = 0

  const skipSpaces = () => {
    while (pos < cleaned.length && /\s/.test(cleaned[pos]!)) {
      pos += 1
    }
  }

  const parseExpression = (): number => {
    let value = parseTerm()
    while (true) {
      skipSpaces()
      const ch = cleaned[pos]
      if (ch === '+') {
        pos += 1
        value += parseTerm()
      } else if (ch === '-') {
        pos += 1
        value -= parseTerm()
      } else {
        break
      }
    }
    return value
  }

  const parseTerm = (): number => {
    let value = parseFactor()
    while (true) {
      skipSpaces()
      const ch = cleaned[pos]
      if (ch === '*') {
        pos += 1
        value *= parseFactor()
      } else if (ch === '/') {
        pos += 1
        const divisor = parseFactor()
        if (divisor === 0) {
          throw new Error('Division by zero')
        }
        value /= divisor
      } else if (ch === '%') {
        pos += 1
        const divisor = parseFactor()
        if (divisor === 0) {
          throw new Error('Modulo by zero')
        }
        value %= divisor
      } else {
        break
      }
    }
    return value
  }

  const parseFactor = (): number => {
    skipSpaces()
    const ch = cleaned[pos]
    if (ch === '+') {
      pos += 1
      return parseFactor()
    }
    if (ch === '-') {
      pos += 1
      return -parseFactor()
    }
    if (ch === '(') {
      pos += 1
      const inner = parseExpression()
      skipSpaces()
      if (cleaned[pos] !== ')') {
        throw new Error('Mismatched parentheses')
      }
      pos += 1
      return inner
    }
    const start = pos
    let hasDot = false
    while (pos < cleaned.length && (/\d/.test(cleaned[pos]!) || (!hasDot && cleaned[pos] === '.'))) {
      if (cleaned[pos] === '.') {
        hasDot = true
      }
      pos += 1
    }
    if (pos === start) {
      throw new Error(`Unexpected token at position ${pos}`)
    }
    const num = Number(cleaned.slice(start, pos))
    if (!Number.isFinite(num)) {
      throw new Error('Invalid number')
    }
    return num
  }

  const result = parseExpression()
  skipSpaces()
  if (pos < cleaned.length) {
    throw new Error(`Unexpected character "${cleaned[pos]}" at position ${pos}`)
  }
  return result
}

@Injectable()
export class AgentToolsService {
  constructor(
    @Optional() private readonly customToolsService?: CustomToolsService,
    @Optional() private readonly credentialsService?: CredentialsService,
    @Optional() private readonly knowledgeService?: KnowledgeService,
  ) {}

  isSupportedTool(toolId: string): toolId is AgentToolId {
    return (AGENT_TOOL_IDS as readonly string[]).includes(toolId)
  }

  validateToolIds(rawTools: unknown): AgentToolId[] {
    if (rawTools === undefined) {
      return []
    }
    if (!Array.isArray(rawTools)) {
      throw new HttpDetailException(HttpStatus.BAD_REQUEST, 'Agent config "tools" must be an array')
    }

    const unique = new Set<AgentToolId>()
    for (const item of rawTools) {
      if (typeof item !== 'string' || !this.isSupportedTool(item.trim())) {
        throw new HttpDetailException(
          HttpStatus.BAD_REQUEST,
          `Unsupported agent tool "${String(item)}". Supported tools: ${AGENT_TOOL_IDS.join(', ')}`,
        )
      }
      unique.add(item.trim() as AgentToolId)
    }
    return [...unique]
  }

  validateUuidList(rawIds: unknown, fieldName: string): string[] {
    if (rawIds === undefined) {
      return []
    }
    if (!Array.isArray(rawIds)) {
      throw new HttpDetailException(
        HttpStatus.BAD_REQUEST,
        `Agent config "${fieldName}" must be an array`,
      )
    }
    const unique = new Set<string>()
    for (const item of rawIds) {
      if (typeof item !== 'string' || item.trim().length === 0) {
        throw new HttpDetailException(
          HttpStatus.BAD_REQUEST,
          `Agent config "${fieldName}" entries must be non-empty strings`,
        )
      }
      unique.add(item.trim())
    }
    return [...unique]
  }

  createTools(toolIds: AgentToolId[], trace?: AgentToolStepTrace[]): DynamicStructuredTool[] {
    return toolIds.map((id) => this.buildTool(id, trace))
  }

  async createCustomHttpTools(
    ownerId: string,
    customToolIds: string[],
    trace?: AgentToolStepTrace[],
  ): Promise<DynamicStructuredTool[]> {
    if (customToolIds.length === 0 || !this.customToolsService) {
      return []
    }

    const records = await this.customToolsService.findManyByIdsForOwner(ownerId, customToolIds)
    return records.map((record) => {
      const schema = isPlainObject(record.input_schema)
        ? record.input_schema
        : { type: 'object', properties: {}, additionalProperties: false }
      const cfg = isPlainObject(record.config) ? record.config : {}

      return this.wrapWithTrace(
        record.name,
        record.description,
        schema,
        async (args) => {
          const urlTemplate = typeof cfg.url === 'string' ? cfg.url : ''
          const resolvedUrl = validatePublicHttpUrl(interpolateUrlTemplate(urlTemplate, args))
          const method = typeof cfg.method === 'string' ? cfg.method.toUpperCase() : 'GET'

          const headers: Record<string, string> = {}
          if (isPlainObject(cfg.headers)) {
            for (const [k, v] of Object.entries(cfg.headers)) {
              if (typeof v === 'string') {
                headers[k] = interpolatePrompt(v, args)
              }
            }
          }

          if (
            typeof cfg.credential_label === 'string' &&
            cfg.credential_label.trim().length > 0 &&
            this.credentialsService
          ) {
            const cred = await this.credentialsService.getSecretWithProviderForOwner(
              ownerId,
              cfg.credential_label.trim(),
            )
            const token = extractApiKey(cred.secret)
            if (!Object.keys(headers).some((k) => k.toLowerCase() === 'authorization')) {
              headers.Authorization = `Bearer ${token}`
            }
          }

          let body: string | undefined
          if (
            method !== 'GET' &&
            method !== 'HEAD' &&
            typeof cfg.body_template === 'string' &&
            cfg.body_template.trim().length > 0
          ) {
            body = interpolatePrompt(cfg.body_template, args)
            if (!Object.keys(headers).some((k) => k.toLowerCase() === 'content-type')) {
              headers['Content-Type'] = 'application/json'
            }
          }

          const response = await fetch(resolvedUrl.toString(), {
            method,
            headers,
            body,
            signal: AbortSignal.timeout(12_000),
          })
          const text = await response.text()
          return JSON.stringify({
            status: response.status,
            ok: response.ok,
            body: truncateOutput(text),
          })
        },
        trace,
      )
    })
  }

  createRagSearchTool(
    ownerId: string,
    knowledgeBaseIds: string[],
    topK: number,
    trace?: AgentToolStepTrace[],
  ): DynamicStructuredTool[] {
    if (knowledgeBaseIds.length === 0 || !this.knowledgeService) {
      return []
    }
    const kbService = this.knowledgeService
    return [
      this.wrapWithTrace(
        'search_knowledge_base',
        'Search the attached knowledge base documents for relevant facts and context before answering.',
        {
          type: 'object',
          properties: {
            query: { type: 'string', description: 'Semantic search query' },
          },
          required: ['query'],
          additionalProperties: false,
        },
        async (args) => {
          const query = typeof args.query === 'string' ? args.query : ''
          const hits = await kbService.searchKnowledgeBases(
            ownerId,
            knowledgeBaseIds,
            query,
            topK,
          )
          return JSON.stringify({
            results: hits.map((hit) => ({
              title: hit.document_title,
              score: Number(hit.score.toFixed(4)),
              content: hit.content,
            })),
          })
        },
        trace,
      ),
    ]
  }

  private wrapWithTrace(
    name: string,
    description: string,
    schema: Record<string, unknown>,
    fn: (input: Record<string, unknown>) => Promise<string>,
    trace?: AgentToolStepTrace[],
  ): DynamicStructuredTool {
    return new DynamicStructuredTool({
      name,
      description,
      schema,
      func: async (input: Record<string, unknown>) => {
        const started = Date.now()
        try {
          const output = truncateOutput(await fn(input))
          trace?.push({
            tool: name,
            input,
            outputPreview: output.slice(0, 300),
            durationMs: Date.now() - started,
            ok: true,
          })
          return output
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error)
          trace?.push({
            tool: name,
            input,
            outputPreview: message.slice(0, 300),
            durationMs: Date.now() - started,
            ok: false,
          })
          return `Tool error (${name}): ${message}`
        }
      },
    })
  }

  private buildTool(id: AgentToolId, trace?: AgentToolStepTrace[]): DynamicStructuredTool {
    switch (id) {
      case 'get_current_time':
        return this.wrapWithTrace(
          'get_current_time',
          'Get the current date and time in ISO-8601 format and an optional IANA timezone (e.g. UTC, Asia/Kolkata).',
          {
            type: 'object',
            properties: {
              timezone: { type: 'string', description: 'Optional IANA timezone, defaults to UTC' },
            },
            additionalProperties: false,
          },
          async (input) => {
            const tz =
              typeof input.timezone === 'string' && input.timezone.trim().length > 0
                ? input.timezone.trim()
                : 'UTC'
            const now = new Date()
            const formatted = new Intl.DateTimeFormat('en-US', {
              timeZone: tz,
              dateStyle: 'full',
              timeStyle: 'long',
            }).format(now)
            return JSON.stringify({ iso: now.toISOString(), timezone: tz, formatted })
          },
          trace,
        )

      case 'calculator':
        return this.wrapWithTrace(
          'calculator',
          'Evaluate a basic arithmetic math expression (supports +, -, *, /, %, and parentheses).',
          {
            type: 'object',
            properties: {
              expression: { type: 'string', description: 'Arithmetic expression, e.g. "(12 + 8) * 3"' },
            },
            required: ['expression'],
            additionalProperties: false,
          },
          async (input) => {
            const expr = typeof input.expression === 'string' ? input.expression : ''
            const value = evaluateArithmetic(expr)
            return JSON.stringify({ expression: expr, result: value })
          },
          trace,
        )

      case 'http_request':
        return this.wrapWithTrace(
          'http_request',
          'Make a public HTTP GET or POST request to an external API or webpage and return the status and body.',
          {
            type: 'object',
            properties: {
              url: { type: 'string', description: 'Public http:// or https:// URL' },
              method: { type: 'string', enum: ['GET', 'POST'] },
              body: { type: 'string', description: 'Optional JSON or text body for POST requests' },
            },
            required: ['url'],
            additionalProperties: false,
          },
          async (input) => {
            const url = validatePublicHttpUrl(String(input.url ?? ''))
            const method = input.method === 'POST' ? 'POST' : 'GET'
            const response = await fetch(url.toString(), {
              method,
              headers:
                method === 'POST' && typeof input.body === 'string'
                  ? { 'Content-Type': 'application/json' }
                  : undefined,
              body: method === 'POST' && typeof input.body === 'string' ? input.body : undefined,
              signal: AbortSignal.timeout(10_000),
            })
            const text = await response.text()
            return JSON.stringify({
              status: response.status,
              ok: response.ok,
              body: truncateOutput(text),
            })
          },
          trace,
        )
    }
  }
}
