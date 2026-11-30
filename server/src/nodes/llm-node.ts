import type { BaseChatModel } from '@langchain/core/language_models/chat_models'
import { HumanMessage, SystemMessage } from '@langchain/core/messages'
import { Annotation, END, START, StateGraph } from '@langchain/langgraph'
import { HttpStatus, Injectable } from '@nestjs/common'

import { HttpDetailException } from '../common/http-detail.exception'
import { CredentialsService } from '../credentials/credentials.service'

import {
  ChatModelOptions,
  createLangChainChatModel,
  extractApiKey,
  extractBaseUrl,
  extractMessageText,
  interpolatePrompt,
  isPlainObject,
  LlmUsageSummary,
  parseJsonResponse,
  parseOptionalBaseUrl,
  summarizeLlmUsage,
} from './llm-shared'
import {
  NodeExecutionContext,
  NodeExecutionResult,
  NodeExecutor,
  NodeTypeDescriptor,
} from './node.types'

export { interpolatePrompt }

export interface LlmNodeConfig {
  credential_label: string
  model: string
  base_url?: string
  prompt: string
  structured_output: boolean
}

const LlmGraphAnnotation = Annotation.Root({
  prompt: Annotation<string>(),
  structuredOutput: Annotation<boolean>(),
  text: Annotation<string>(),
  parsed: Annotation<unknown>(),
  usage: Annotation<LlmUsageSummary | undefined>(),
})

@Injectable()
export class LlmNodeExecutor implements NodeExecutor<LlmNodeConfig> {
  readonly descriptor: NodeTypeDescriptor = {
    type: 'llm',
    version: 1,
    label: 'LLM',
    category: 'ai',
    icon: 'sparkles',
    outputs: ['default'],
    config_schema: {
      required: ['model'],
      properties: {
        credential_label: { type: 'string', default: '' },
        model: { type: 'string' },
        base_url: { type: 'string', default: '' },
        prompt: { type: 'string', default: '' },
        structured_output: { type: 'boolean', default: false },
      },
    },
  }

  constructor(private readonly credentialsService: CredentialsService) {}

  validateConfig(config: unknown): LlmNodeConfig {
    if (!isPlainObject(config)) {
      throw new HttpDetailException(HttpStatus.BAD_REQUEST, 'LLM config must be an object')
    }
    if (typeof config.model !== 'string' || config.model.trim().length === 0) {
      throw new HttpDetailException(HttpStatus.BAD_REQUEST, 'LLM config "model" is required')
    }

    const credentialLabel =
      typeof config.credential_label === 'string' ? config.credential_label.trim() : ''
    const baseUrl = parseOptionalBaseUrl(config.base_url, 'LLM')
    const prompt = typeof config.prompt === 'string' ? config.prompt : ''
    const structuredOutput = config.structured_output === true

    return {
      credential_label: credentialLabel,
      model: config.model.trim(),
      ...(baseUrl ? { base_url: baseUrl } : {}),
      prompt,
      structured_output: structuredOutput,
    }
  }

  protected createChatModel(
    provider: string,
    model: string,
    apiKey: string,
    options?: ChatModelOptions,
  ): Promise<BaseChatModel> {
    return createLangChainChatModel(provider, model, apiKey, options)
  }

  async execute(config: LlmNodeConfig, ctx: NodeExecutionContext): Promise<NodeExecutionResult> {
    const validated = this.validateConfig(config)
    if (!validated.credential_label) {
      throw new HttpDetailException(
        HttpStatus.BAD_REQUEST,
        'LLM node requires a credential_label matching a saved credential',
      )
    }

    const credential = await this.credentialsService.getSecretWithProviderForOwner(
      ctx.ownerId,
      validated.credential_label,
    )
    const apiKey = extractApiKey(credential.secret)
    const baseURL = validated.base_url ?? extractBaseUrl(credential.secret)
    const chatModel = await this.createChatModel(
      credential.provider,
      validated.model,
      apiKey,
      baseURL ? { baseURL } : undefined,
    )

    const input = isPlainObject(ctx.input) ? ctx.input : {}
    const renderedPrompt = interpolatePrompt(validated.prompt, input)

    const graph = new StateGraph(LlmGraphAnnotation)
      .addNode('invoke_model', async (state) => {
        const messages = state.structuredOutput
          ? [
              new SystemMessage(
                'Respond with valid JSON only, without markdown or extra commentary.',
              ),
              new HumanMessage(state.prompt),
            ]
          : [new HumanMessage(state.prompt)]

        const aiMessage = await chatModel.invoke(messages, {
          signal: AbortSignal.timeout(45_000),
        })
        const text = extractMessageText(aiMessage.content)
        let parsed: unknown = null
        if (state.structuredOutput) {
          try {
            parsed = parseJsonResponse(text)
          } catch {
            throw new HttpDetailException(
              HttpStatus.BAD_GATEWAY,
              'LLM did not return valid JSON for structured_output',
            )
          }
        }
        return {
          text,
          parsed,
          usage: summarizeLlmUsage([aiMessage], validated.model),
        }
      })
      .addEdge(START, 'invoke_model')
      .addEdge('invoke_model', END)
      .compile()

    const finalState = await graph.invoke({
      prompt: renderedPrompt,
      structuredOutput: validated.structured_output,
      text: '',
      parsed: null,
      usage: undefined,
    })

    return {
      output: {
        text: finalState.text,
        ...(validated.structured_output ? { parsed: finalState.parsed } : {}),
        model: validated.model,
        provider: credential.provider,
        structured_output: validated.structured_output,
        ...(finalState.usage ? { usage: finalState.usage } : {}),
      },
      outputHandle: 'default',
      status: 'completed',
    }
  }
}
