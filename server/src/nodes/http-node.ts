import { HttpStatus, Injectable, Optional } from '@nestjs/common'

import { HttpDetailException } from '../common/http-detail.exception'
import { validatePublicHttpUrl } from '../common/public-http'
import { CredentialsService } from '../credentials/credentials.service'

import { extractApiKey, interpolatePrompt, isPlainObject } from './llm-shared'
import {
  NodeExecutionContext,
  NodeExecutionResult,
  NodeExecutor,
  NodeTypeDescriptor,
} from './node.types'

export const HTTP_NODE_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const
export type HttpNodeMethod = (typeof HTTP_NODE_METHODS)[number]

const MAX_RESPONSE_TEXT_CHARS = 32_000

export interface HttpNodeConfig {
  url: string
  method: HttpNodeMethod
  credential_label?: string
  headers: Record<string, string>
  body: string | null
}

@Injectable()
export class HttpNodeExecutor implements NodeExecutor<HttpNodeConfig> {
  readonly descriptor: NodeTypeDescriptor = {
    type: 'http',
    version: 1,
    label: 'HTTP',
    category: 'io',
    icon: 'world-www',
    outputs: ['default'],
    config_schema: {
      required: ['url'],
      properties: {
        url: { type: 'string', default: '' },
        method: {
          type: 'string',
          enum: [...HTTP_NODE_METHODS],
          default: 'GET',
        },
        credential_label: { type: 'string', default: '' },
        headers: {
          type: 'object',
          additionalProperties: { type: 'string' },
          default: {},
        },
        body: { type: 'string', nullable: true, default: null },
      },
    },
  }

  constructor(@Optional() private readonly credentialsService?: CredentialsService) {}

  validateConfig(config: unknown): HttpNodeConfig {
    if (!isPlainObject(config)) {
      throw new HttpDetailException(HttpStatus.BAD_REQUEST, 'HTTP config must be an object')
    }
    if (typeof config.url !== 'string' || config.url.trim().length === 0) {
      throw new HttpDetailException(HttpStatus.BAD_REQUEST, 'HTTP config "url" is required')
    }

    const rawMethod =
      typeof config.method === 'string' ? config.method.trim().toUpperCase() : 'GET'
    if (!(HTTP_NODE_METHODS as readonly string[]).includes(rawMethod)) {
      throw new HttpDetailException(
        HttpStatus.BAD_REQUEST,
        `HTTP config "method" must be one of: ${HTTP_NODE_METHODS.join(', ')}`,
      )
    }

    const headers: Record<string, string> = {}
    if (config.headers !== undefined && config.headers !== null) {
      if (!isPlainObject(config.headers)) {
        throw new HttpDetailException(
          HttpStatus.BAD_REQUEST,
          'HTTP config "headers" must be a key-value object',
        )
      }
      for (const [key, val] of Object.entries(config.headers)) {
        if (key.trim() && val !== undefined && val !== null) {
          headers[key.trim()] = typeof val === 'string' ? val : String(val)
        }
      }
    }

    let body: string | null = null
    if (config.body !== undefined && config.body !== null) {
      if (typeof config.body !== 'string') {
        throw new HttpDetailException(HttpStatus.BAD_REQUEST, 'HTTP config "body" must be string or null')
      }
      body = config.body
    }

    const credentialLabel =
      typeof config.credential_label === 'string' ? config.credential_label.trim() : ''

    return {
      url: config.url.trim(),
      method: rawMethod as HttpNodeMethod,
      ...(credentialLabel ? { credential_label: credentialLabel } : {}),
      headers,
      body,
    }
  }

  async execute(config: HttpNodeConfig, ctx: NodeExecutionContext): Promise<NodeExecutionResult> {
    const validated = this.validateConfig(config)
    const input = isPlainObject(ctx.input) ? ctx.input : {}

    const renderedUrl = interpolatePrompt(validated.url, input).trim()
    let resolvedUrl: URL
    try {
      resolvedUrl = validatePublicHttpUrl(renderedUrl)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Invalid HTTP node URL'
      throw new HttpDetailException(HttpStatus.BAD_REQUEST, message)
    }

    const headers: Record<string, string> = {}
    for (const [key, val] of Object.entries(validated.headers)) {
      headers[key] = interpolatePrompt(val, input)
    }

    if (validated.credential_label && this.credentialsService) {
      const cred = await this.credentialsService.getSecretWithProviderForOwner(
        ctx.ownerId,
        validated.credential_label,
      )
      const token = extractApiKey(cred.secret)
      if (!Object.keys(headers).some((k) => k.toLowerCase() === 'authorization')) {
        headers.Authorization = `Bearer ${token}`
      }
    }

    let body: string | undefined
    if (validated.method !== 'GET' && validated.body !== null && validated.body.trim().length > 0) {
      body = interpolatePrompt(validated.body, input)
      if (!Object.keys(headers).some((k) => k.toLowerCase() === 'content-type')) {
        headers['Content-Type'] = 'application/json'
      }
    }

    const response = await fetch(resolvedUrl.toString(), {
      method: validated.method,
      headers,
      body,
      signal: AbortSignal.timeout(15_000),
    })

    const rawText = await response.text()
    const text =
      rawText.length > MAX_RESPONSE_TEXT_CHARS
        ? `${rawText.slice(0, MAX_RESPONSE_TEXT_CHARS)}… [truncated]`
        : rawText

    const contentType = response.headers.get('content-type') ?? ''
    let data: unknown = null
    if (contentType.includes('application/json') || rawText.trim().startsWith('{') || rawText.trim().startsWith('[')) {
      try {
        data = JSON.parse(rawText) as unknown
      } catch {
        data = null
      }
    }

    const responseHeaders: Record<string, string> = {}
    response.headers.forEach((value, key) => {
      responseHeaders[key] = value
    })

    return {
      output: {
        status: response.status,
        ok: response.ok,
        url: resolvedUrl.toString(),
        headers: responseHeaders,
        text,
        data,
      },
      outputHandle: 'default',
      status: 'completed',
    }
  }
}
