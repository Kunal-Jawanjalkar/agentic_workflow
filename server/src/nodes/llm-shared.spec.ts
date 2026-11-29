import { ChatAnthropic } from '@langchain/anthropic'
import { ChatGoogleGenerativeAI } from '@langchain/google-genai'
import { ChatGroq } from '@langchain/groq'
import { ChatOpenAI } from '@langchain/openai'
import { ConfigurableModel } from 'langchain/chat_models/universal'

import { HttpDetailException } from '../common/http-detail.exception'

import {
  createLangChainChatModel,
  extractBaseUrl,
  normalizeLangChainProvider,
  parseOptionalBaseUrl,
} from './llm-shared'

async function unwrapModel(modelOrConfigurable: unknown): Promise<unknown> {
  if (modelOrConfigurable instanceof ConfigurableModel) {
    return modelOrConfigurable._getModelInstance()
  }
  return modelOrConfigurable
}

describe('createLangChainChatModel (dynamic via initChatModel)', () => {
  it('normalizes Google/Gemini provider aliases to google-genai', () => {
    expect(normalizeLangChainProvider('google')).toBe('google-genai')
    expect(normalizeLangChainProvider('gemini')).toBe('google-genai')
    expect(normalizeLangChainProvider('groq')).toBe('groq')
  })

  it('dynamically instantiates openai, anthropic, google-genai, and groq from provider and model', async () => {
    const openaiModel = await unwrapModel(
      await createLangChainChatModel('openai', 'gpt-4o-mini', 'sk-test'),
    )
    expect(openaiModel).toBeInstanceOf(ChatOpenAI)

    const anthropicModel = await unwrapModel(
      await createLangChainChatModel('anthropic', 'claude-sonnet-4-20250514', 'sk-ant'),
    )
    expect(anthropicModel).toBeInstanceOf(ChatAnthropic)

    const geminiModel = await unwrapModel(
      await createLangChainChatModel('gemini', 'gemini-3.5-flash', 'aiza'),
    )
    expect(geminiModel).toBeInstanceOf(ChatGoogleGenerativeAI)

    const groqModel = await unwrapModel(
      await createLangChainChatModel('groq', 'openai/gpt-oss-120b', 'gsk-test'),
    )
    expect(groqModel).toBeInstanceOf(ChatGroq)
    expect((groqModel as ChatGroq).model).toBe('openai/gpt-oss-120b')
  })

  it('falls back to custom OpenAI-compatible client when an unknown provider supplies a baseURL', async () => {
    const client = await createLangChainChatModel('my-vllm', 'meta-llama/Llama-3-70B', 'tok-1', {
      baseURL: 'https://llm.example.com/v1/',
    })

    expect(client).toBeInstanceOf(ChatOpenAI)
    expect((client as ChatOpenAI).model).toBe('meta-llama/Llama-3-70B')
    expect((client as ChatOpenAI).clientConfig?.baseURL).toBe('https://llm.example.com/v1')
  })

  it('rejects unknown providers that have no baseURL configured', async () => {
    await expect(
      createLangChainChatModel('unknown-provider', 'some-model', 'key-1'),
    ).rejects.toThrow(HttpDetailException)
  })

  it('extracts and validates optional base URLs cleanly', () => {
    expect(extractBaseUrl({ apiKey: 'k', baseUrl: 'http://localhost:11434/v1/' })).toBe(
      'http://localhost:11434/v1',
    )
    expect(extractBaseUrl({ apiKey: 'k' })).toBeUndefined()
    expect(parseOptionalBaseUrl('', 'LLM')).toBeUndefined()
    expect(() => parseOptionalBaseUrl('ftp://invalid.local/v1', 'LLM')).toThrow(HttpDetailException)
  })
})
