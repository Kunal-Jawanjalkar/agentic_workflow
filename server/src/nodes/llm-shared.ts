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

export interface LlmUsageSummary {
  input_tokens: number
  output_tokens: number
  total_tokens: number
  cost_usd: number
}

const MODEL_PRICING_PER_1M: Array<[pattern: string, inputUsd: number, outputUsd: number]> = [
  ['gpt-4o-mini', 0.15, 0.6],
  ['gpt-4o', 2.5, 10.0],
  ['gpt-4.1-nano', 0.1, 0.4],
  ['gpt-4.1-mini', 0.4, 1.6],
  ['gpt-4.1', 2.0, 8.0],
  ['gpt-5-nano', 0.05, 0.4],
  ['gpt-5-mini', 0.25, 2.0],
  ['gpt-5', 1.25, 10.0],
  ['o3-mini', 1.1, 4.4],
  ['o4-mini', 1.1, 4.4],
  ['o1', 15.0, 60.0],
  ['o3', 2.0, 8.0],
  ['claude-haiku', 0.8, 4.0],
  ['claude-3-5-haiku', 0.8, 4.0],
  ['claude-sonnet', 3.0, 15.0],
  ['claude-3-5-sonnet', 3.0, 15.0],
  ['claude-opus', 15.0, 75.0],
  ['gemini-2.0-flash', 0.1, 0.4],
  ['gemini-2.5-flash', 0.3, 2.5],
  ['gemini-3.5-flash', 0.3, 2.5],
  ['gemini-flash', 0.15, 0.6],
  ['gemini-2.5-pro', 1.25, 10.0],
  ['gemini-pro', 1.25, 5.0],
]

const DEFAULT_MODEL_PRICING: [number, number] = [0.5, 1.5]

function nonNegativeNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null
}

export function estimateLlmCostUsd(
  model: string,
  inputTokens: number,
  outputTokens: number,
): number {
  const safeInput = Math.max(0, inputTokens)
  const safeOutput = Math.max(0, outputTokens)
  if (safeInput === 0 && safeOutput === 0) {
    return 0
  }
  const normalized = model.trim().toLowerCase()
  const matched = MODEL_PRICING_PER_1M.find(([pattern]) => normalized.includes(pattern))
  const [inputPer1M, outputPer1M] = matched ? [matched[1], matched[2]] : DEFAULT_MODEL_PRICING
  const rawCost = (safeInput * inputPer1M + safeOutput * outputPer1M) / 1_000_000
  return Math.round(rawCost * 1_000_000) / 1_000_000
}

export function extractTokenUsageFromMessage(
  message: unknown,
): { input_tokens: number; output_tokens: number; total_tokens: number } | null {
  if (!isPlainObject(message)) {
    return null
  }
  if (isPlainObject(message.usage_metadata)) {
    const input = nonNegativeNumber(message.usage_metadata.input_tokens) ?? 0
    const output = nonNegativeNumber(message.usage_metadata.output_tokens) ?? 0
    const total = nonNegativeNumber(message.usage_metadata.total_tokens) ?? input + output
    if (
      nonNegativeNumber(message.usage_metadata.input_tokens) !== null ||
      nonNegativeNumber(message.usage_metadata.output_tokens) !== null ||
      nonNegativeNumber(message.usage_metadata.total_tokens) !== null
    ) {
      return { input_tokens: input, output_tokens: output, total_tokens: total }
    }
  }
  if (isPlainObject(message.response_metadata)) {
    const tokenUsage = isPlainObject(message.response_metadata.tokenUsage)
      ? message.response_metadata.tokenUsage
      : null
    if (tokenUsage) {
      const input = nonNegativeNumber(tokenUsage.promptTokens) ?? 0
      const output = nonNegativeNumber(tokenUsage.completionTokens) ?? 0
      const total = nonNegativeNumber(tokenUsage.totalTokens) ?? input + output
      if (input > 0 || output > 0 || total > 0) {
        return { input_tokens: input, output_tokens: output, total_tokens: total }
      }
    }
    const geminiUsage = isPlainObject(message.response_metadata.usageMetadata)
      ? message.response_metadata.usageMetadata
      : null
    if (geminiUsage) {
      const input = nonNegativeNumber(geminiUsage.promptTokenCount) ?? 0
      const output = nonNegativeNumber(geminiUsage.candidatesTokenCount) ?? 0
      const total = nonNegativeNumber(geminiUsage.totalTokenCount) ?? input + output
      if (input > 0 || output > 0 || total > 0) {
        return { input_tokens: input, output_tokens: output, total_tokens: total }
      }
    }
  }
  return null
}

export function summarizeLlmUsage(
  messages: readonly unknown[],
  model: string,
): LlmUsageSummary | undefined {
  let hasUsage = false
  let inputTokens = 0
  let outputTokens = 0
  let totalTokens = 0

  for (const message of messages) {
    const usage = extractTokenUsageFromMessage(message)
    if (!usage) {
      continue
    }
    hasUsage = true
    inputTokens += usage.input_tokens
    outputTokens += usage.output_tokens
    totalTokens += usage.total_tokens
  }

  if (!hasUsage) {
    return undefined
  }

  return {
    input_tokens: inputTokens,
    output_tokens: outputTokens,
    total_tokens: totalTokens,
    cost_usd: estimateLlmCostUsd(model, inputTokens, outputTokens),
  }
}

export function extractCostUsdFromOutput(output: unknown): number {
  if (!isPlainObject(output)) {
    return 0
  }
  if (isPlainObject(output.usage)) {
    const nested = nonNegativeNumber(output.usage.cost_usd)
    if (nested !== null) {
      return nested
    }
  }
  return nonNegativeNumber(output.cost_usd) ?? 0
}
