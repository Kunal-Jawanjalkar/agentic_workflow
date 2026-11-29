import type { EmbeddingsInterface } from '@langchain/core/embeddings'
import { GoogleGenerativeAIEmbeddings } from '@langchain/google-genai'
import { OpenAIEmbeddings } from '@langchain/openai'
import { HttpStatus } from '@nestjs/common'

import { HttpDetailException } from '../common/http-detail.exception'

export function splitTextIntoChunks(
  rawText: string,
  chunkSize = 800,
  overlap = 120,
): string[] {
  const normalized = rawText.replace(/\r\n/g, '\n').trim()
  if (!normalized) {
    return []
  }
  if (normalized.length <= chunkSize) {
    return [normalized]
  }

  const chunks: string[] = []
  let start = 0
  const safeOverlap = Math.min(overlap, Math.floor(chunkSize / 2))

  while (start < normalized.length) {
    let end = Math.min(start + chunkSize, normalized.length)
    if (end < normalized.length) {
      const paragraphBreak = normalized.lastIndexOf('\n\n', end)
      const sentenceBreak = normalized.lastIndexOf('. ', end)
      const spaceBreak = normalized.lastIndexOf(' ', end)
      const candidate =
        paragraphBreak > start + chunkSize * 0.4
          ? paragraphBreak
          : sentenceBreak > start + chunkSize * 0.4
            ? sentenceBreak + 1
            : spaceBreak > start + chunkSize * 0.4
              ? spaceBreak
              : end
      end = candidate
    }

    const slice = normalized.slice(start, end).trim()
    if (slice) {
      chunks.push(slice)
    }
    if (end >= normalized.length) {
      break
    }
    const nextStart = end - safeOverlap
    start = nextStart > start ? nextStart : end
  }

  return chunks
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) {
    return 0
  }
  let dot = 0
  let normA = 0
  let normB = 0
  for (let index = 0; index < a.length; index += 1) {
    const va = a[index]!
    const vb = b[index]!
    dot += va * vb
    normA += va * va
    normB += vb * vb
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB)
  return denom === 0 ? 0 : dot / denom
}

export function defaultEmbeddingModelForProvider(provider: string): string {
  const normalized = provider.trim().toLowerCase()
  if (
    normalized === 'google' ||
    normalized === 'gemini' ||
    normalized === 'google-genai' ||
    normalized === 'google_genai'
  ) {
    return 'gemini-embedding-001'
  }
  return 'text-embedding-3-small'
}

export function createEmbeddingsClient(
  provider: string,
  model: string,
  apiKey: string,
): EmbeddingsInterface {
  const normalized = provider.trim().toLowerCase()
  switch (normalized) {
    case 'openai':
      return new OpenAIEmbeddings({ model, apiKey, maxRetries: 0 })
    case 'google':
    case 'gemini':
    case 'google-genai':
    case 'google_genai':
      return new GoogleGenerativeAIEmbeddings({ model, apiKey })
    default:
      throw new HttpDetailException(
        HttpStatus.BAD_REQUEST,
        `Embeddings are supported for OpenAI and Google credentials (got "${provider}")`,
      )
  }
}
