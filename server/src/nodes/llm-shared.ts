import { ChatAnthropic } from '@langchain/anthropic'
import type { BaseChatModel } from '@langchain/core/language_models/chat_models'
import { ChatGoogleGenerativeAI } from '@langchain/google-genai'
import { ChatOpenAI } from '@langchain/openai'
import { HttpStatus } from '@nestjs/common'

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

export function createLangChainChatModel(
  provider: string,
  model: string,
  apiKey: string,
): BaseChatModel {
  const normalized = provider.trim().toLowerCase()
  switch (normalized) {
    case 'openai':
      return new ChatOpenAI({ model, apiKey, maxRetries: 0 })
    case 'anthropic':
      return new ChatAnthropic({ model, apiKey, maxRetries: 0 })
    case 'google':
    case 'gemini':
    case 'google-genai':
    case 'google_genai':
      return new ChatGoogleGenerativeAI({ model, apiKey, maxRetries: 0 })
    default:
      throw new HttpDetailException(
        HttpStatus.BAD_REQUEST,
        `Unsupported LLM credential provider "${provider}"`,
      )
  }
}
