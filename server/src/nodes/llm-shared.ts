import type { BaseChatModel } from '@langchain/core/language_models/chat_models'
import { ChatOpenAI } from '@langchain/openai'
import { HttpStatus } from '@nestjs/common'
import { initChatModel, MODEL_PROVIDER_CONFIG } from 'langchain/chat_models/universal'

import { HttpDetailException } from '../common/http-detail.exception'

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function lookupPath(source: Record<string, unknown>, path: string): unknown {
  const parts = path
    .split('.')
    .map((part) => part.trim())
    .filter(Boolean)
  let current: unknown = source
  for (const part of parts) {
    if (!isPlainObject(current) || !(part in current)) {
      return undefined
    }
    current = current[part]
  }
  return current
}

export function interpolatePrompt(template: string, input: Record<string, unknown>): string {
  return template.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (_match, rawPath: string) => {
    const resolved = lookupPath(input, rawPath)
    if (resolved === undefined || resolved === null) {
      return ''
    }
    if (typeof resolved === 'object') {
      return JSON.stringify(resolved)
    }
    return String(resolved)
  })
}

export function extractMessageText(content: unknown): string {
  if (typeof content === 'string') {
    return content
  }
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === 'string') {
          return part
        }
        if (isPlainObject(part) && typeof part.text === 'string') {
          return part.text
        }
        return ''
      })
      .join('')
  }
  return content == null ? '' : String(content)
}

export function parseJsonResponse(text: string): unknown {
  const trimmed = text.trim()
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i)
  const candidate = fenced ? fenced[1] : trimmed
  return JSON.parse(candidate) as unknown
}

export function extractApiKey(secret: Record<string, unknown>): string {
  const candidate = secret.apiKey ?? secret.api_key ?? secret.token
  if (typeof candidate !== 'string' || candidate.trim().length === 0) {
    throw new HttpDetailException(
      HttpStatus.BAD_REQUEST,
      'Selected credential does not contain an apiKey, api_key, or token',
    )
  }
  return candidate.trim()
}

const PROVIDER_ALIASES: Record<string, string> = {
  google: 'google-genai',
  gemini: 'google-genai',
  google_genai: 'google-genai',
  'google-genai': 'google-genai',
}

export interface ChatModelOptions {
  baseURL?: string
}

export function normalizeLangChainProvider(provider: string): string {
  const normalized = provider.trim().toLowerCase()
  return PROVIDER_ALIASES[normalized] ?? normalized
}

export function validateHttpBaseUrl(rawUrl: string): string {
  let parsed: URL
  try {
    parsed = new URL(rawUrl.trim())
  } catch {
    throw new HttpDetailException(HttpStatus.BAD_REQUEST, `Invalid Base URL "${rawUrl}"`)
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new HttpDetailException(
      HttpStatus.BAD_REQUEST,
      'Base URL must use http:// or https:// protocol',
    )
  }
  return parsed.toString().replace(/\/+$/, '')
}

export function extractBaseUrl(secret: Record<string, unknown>): string | undefined {
  const candidate = secret.baseUrl ?? secret.base_url ?? secret.endpoint
  if (typeof candidate !== 'string' || candidate.trim().length === 0) {
    return undefined
  }
  return validateHttpBaseUrl(candidate)
}

export function parseOptionalBaseUrl(rawValue: unknown, nodeLabel: string): string | undefined {
  if (rawValue === undefined || rawValue === null) {
    return undefined
  }
  if (typeof rawValue !== 'string') {
    throw new HttpDetailException(
      HttpStatus.BAD_REQUEST,
      `${nodeLabel} config "base_url" must be a string`,
    )
  }
  const trimmed = rawValue.trim()
  if (trimmed.length === 0) {
    return undefined
  }
  return validateHttpBaseUrl(trimmed)
}

export async function createLangChainChatModel(
  provider: string,
  model: string,
  apiKey: string,
  options?: ChatModelOptions,
): Promise<BaseChatModel> {
  const modelProvider = normalizeLangChainProvider(provider)
  const explicitBaseUrl = options?.baseURL?.trim()
    ? validateHttpBaseUrl(options.baseURL)
    : undefined

  const initParams: Record<string, unknown> = {
    ...(modelProvider ? { modelProvider } : {}),
    apiKey,
    maxRetries: 0,
    ...(explicitBaseUrl ? { configuration: { baseURL: explicitBaseUrl } } : {}),
  }

  try {
    return (await initChatModel(model, initParams)) as unknown as BaseChatModel
  } catch (error) {
    const errCode =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code?: unknown }).code)
        : ''
    const isVmDynamicImportError =
      errCode.startsWith('ERR_VM_DYNAMIC_IMPORT') ||
      (error instanceof Error &&
        /dynamic import|--experimental-vm-modules/i.test(error.message)) ||
      process.env.JEST_WORKER_ID !== undefined
    if (isVmDynamicImportError && modelProvider in MODEL_PROVIDER_CONFIG) {
      const entry =
        MODEL_PROVIDER_CONFIG[modelProvider as keyof typeof MODEL_PROVIDER_CONFIG]
      try {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const mod = require(entry.package) as Record<
          string,
          new (fields: Record<string, unknown>) => BaseChatModel
        >
        const ModelCtor = mod[entry.className]
        if (typeof ModelCtor === 'function') {
          const { modelProvider: _unused, ...ctorFields } = initParams
          return new ModelCtor({ model, ...ctorFields })
        }
      } catch {
        // Fall through to explicitBaseUrl / error handling below.
      }
    }

    if (explicitBaseUrl) {
      return new ChatOpenAI({
        model,
        apiKey,
        maxRetries: 0,
        useResponsesApi: false,
        configuration: { baseURL: explicitBaseUrl },
      })
    }
    const message =
      error instanceof Error
        ? error.message
        : `Unsupported LLM credential provider "${provider}"`
    throw new HttpDetailException(HttpStatus.BAD_REQUEST, message)
  }
}
