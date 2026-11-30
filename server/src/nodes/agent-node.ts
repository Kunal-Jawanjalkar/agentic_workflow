import type { BaseChatModel } from '@langchain/core/language_models/chat_models'
import {
  AIMessage,
  BaseMessage,
  HumanMessage,
  SystemMessage,
  ToolMessage,
} from '@langchain/core/messages'
import { END, MessagesAnnotation, START, StateGraph } from '@langchain/langgraph'
import { HttpStatus, Injectable, Optional } from '@nestjs/common'

import { HttpDetailException } from '../common/http-detail.exception'
import { CredentialsService } from '../credentials/credentials.service'

import {
  AgentMemoryService,
  DEFAULT_AGENT_MEMORY_WINDOW,
  MAX_AGENT_MEMORY_WINDOW,
} from './agent-memory.service'
import {
  AGENT_TOOL_IDS,
  AgentToolId,
  AgentToolStepTrace,
  AgentToolsService,
} from './agent-tools.service'
import {
  ChatModelOptions,
  createLangChainChatModel,
  extractApiKey,
  extractBaseUrl,
  extractMessageText,
  interpolatePrompt,
  isPlainObject,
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

export const DEFAULT_AGENT_MAX_ITERATIONS = 5
export const MAX_AGENT_ITERATIONS = 20
export const DEFAULT_RAG_TOP_K = 4

export interface AgentNodeConfig {
  credential_label: string
  model: string
  base_url?: string
  system_prompt: string
  prompt: string
  tools: AgentToolId[]
  custom_tool_ids: string[]
  knowledge_base_ids: string[]
  rag_top_k: number
  memory_enabled: boolean
  memory_session_key: string
  memory_window: number
  max_iterations: number
  structured_output: boolean
}

function isAiMessage(msg: BaseMessage | undefined): msg is AIMessage {
  return Boolean(msg && (msg instanceof AIMessage || msg._getType?.() === 'ai'))
}

function findLastAiMessage(messages: BaseMessage[]): AIMessage | undefined {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const msg = messages[index]
    if (isAiMessage(msg)) {
      return msg
    }
  }
  return undefined
}

@Injectable()
export class AgentNodeExecutor implements NodeExecutor<AgentNodeConfig> {
  readonly descriptor: NodeTypeDescriptor = {
    type: 'agent',
    version: 1,
    label: 'Agent',
    category: 'ai',
    icon: 'robot',
    outputs: ['default'],
    config_schema: {
      required: ['model'],
      properties: {
        credential_label: { type: 'string', default: '' },
        model: { type: 'string', default: 'gemini-3.5-flash' },
        base_url: { type: 'string', default: '' },
        system_prompt: { type: 'string', default: '' },
        prompt: { type: 'string', default: '' },
        tools: {
          type: 'array',
          default: [],
          items: { type: 'string', enum: [...AGENT_TOOL_IDS] },
        },
        custom_tool_ids: { type: 'array', default: [], items: { type: 'string' } },
        knowledge_base_ids: { type: 'array', default: [], items: { type: 'string' } },
        rag_top_k: { type: 'integer', default: DEFAULT_RAG_TOP_K },
        memory_enabled: { type: 'boolean', default: false },
        memory_session_key: { type: 'string', default: 'default' },
        memory_window: { type: 'integer', default: DEFAULT_AGENT_MEMORY_WINDOW },
        max_iterations: { type: 'integer', default: DEFAULT_AGENT_MAX_ITERATIONS },
        structured_output: { type: 'boolean', default: false },
      },
    },
  }

  constructor(
    private readonly credentialsService: CredentialsService,
    private readonly agentTools: AgentToolsService,
    @Optional() private readonly agentMemory?: AgentMemoryService,
  ) {}

  validateConfig(config: unknown): AgentNodeConfig {
    if (!isPlainObject(config)) {
      throw new HttpDetailException(HttpStatus.BAD_REQUEST, 'Agent config must be an object')
    }
    if (typeof config.model !== 'string' || config.model.trim().length === 0) {
      throw new HttpDetailException(HttpStatus.BAD_REQUEST, 'Agent config "model" is required')
    }

    const credentialLabel =
      typeof config.credential_label === 'string' ? config.credential_label.trim() : ''
    const baseUrl = parseOptionalBaseUrl(config.base_url, 'Agent')
    const systemPrompt = typeof config.system_prompt === 'string' ? config.system_prompt : ''
    const prompt = typeof config.prompt === 'string' ? config.prompt : ''
    const tools = this.agentTools.validateToolIds(config.tools)
    const customToolIds = this.agentTools.validateUuidList(
      config.custom_tool_ids,
      'custom_tool_ids',
    )
    const knowledgeBaseIds = this.agentTools.validateUuidList(
      config.knowledge_base_ids,
      'knowledge_base_ids',
    )
    const structuredOutput = config.structured_output === true
    const memoryEnabled = config.memory_enabled === true
    const memorySessionKey =
      typeof config.memory_session_key === 'string' && config.memory_session_key.trim().length > 0
        ? config.memory_session_key.trim()
        : 'default'

    let ragTopK = DEFAULT_RAG_TOP_K
    if (config.rag_top_k !== undefined) {
      const parsedTopK = Number(config.rag_top_k)
      if (!Number.isInteger(parsedTopK) || parsedTopK < 1 || parsedTopK > 20) {
        throw new HttpDetailException(
          HttpStatus.BAD_REQUEST,
          'Agent config "rag_top_k" must be an integer between 1 and 20',
        )
      }
      ragTopK = parsedTopK
    }

    let memoryWindow = DEFAULT_AGENT_MEMORY_WINDOW
    if (config.memory_window !== undefined) {
      const parsedWindow = Number(config.memory_window)
      if (!Number.isInteger(parsedWindow) || parsedWindow < 1 || parsedWindow > MAX_AGENT_MEMORY_WINDOW) {
        throw new HttpDetailException(
          HttpStatus.BAD_REQUEST,
          `Agent config "memory_window" must be an integer between 1 and ${MAX_AGENT_MEMORY_WINDOW}`,
        )
      }
      memoryWindow = parsedWindow
    }

    let maxIterations = DEFAULT_AGENT_MAX_ITERATIONS
    if (config.max_iterations !== undefined) {
      const parsed = Number(config.max_iterations)
      if (!Number.isInteger(parsed) || parsed < 1 || parsed > MAX_AGENT_ITERATIONS) {
        throw new HttpDetailException(
          HttpStatus.BAD_REQUEST,
          `Agent config "max_iterations" must be an integer between 1 and ${MAX_AGENT_ITERATIONS}`,
        )
      }
      maxIterations = parsed
    }

    return {
      credential_label: credentialLabel,
      model: config.model.trim(),
      ...(baseUrl ? { base_url: baseUrl } : {}),
      system_prompt: systemPrompt,
      prompt,
      tools,
      custom_tool_ids: customToolIds,
      knowledge_base_ids: knowledgeBaseIds,
      rag_top_k: ragTopK,
      memory_enabled: memoryEnabled,
      memory_session_key: memorySessionKey,
      memory_window: memoryWindow,
      max_iterations: maxIterations,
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

  async execute(config: AgentNodeConfig, ctx: NodeExecutionContext): Promise<NodeExecutionResult> {
    const validated = this.validateConfig(config)
    if (!validated.credential_label) {
      throw new HttpDetailException(
        HttpStatus.BAD_REQUEST,
        'Agent node requires a credential_label matching a saved credential',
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
    const renderedSystem = interpolatePrompt(validated.system_prompt, input).trim()
    const renderedPrompt = interpolatePrompt(validated.prompt, input).trim()

    const stepTrace: AgentToolStepTrace[] = []
    const builtInTools = this.agentTools.createTools(validated.tools, stepTrace)
    const customTools = await this.agentTools.createCustomHttpTools(
      ctx.ownerId,
      validated.custom_tool_ids,
      stepTrace,
    )
    const ragTools = this.agentTools.createRagSearchTool(
      ctx.ownerId,
      validated.knowledge_base_ids,
      validated.rag_top_k,
      stepTrace,
    )
    const tools = [...builtInTools, ...customTools, ...ragTools]

    const runnableModel =
      tools.length > 0 && typeof chatModel.bindTools === 'function'
        ? chatModel.bindTools(tools)
        : chatModel

    const systemParts: string[] = []
    if (renderedSystem) {
      systemParts.push(renderedSystem)
    }
    if (ragTools.length > 0) {
      systemParts.push(
        'You have access to a search_knowledge_base tool. Search it whenever answering questions that depend on user documents or knowledge base data.',
      )
    }
    if (validated.structured_output) {
      systemParts.push('Respond with valid JSON only, without markdown or extra commentary.')
    }

    const userContent =
      renderedPrompt ||
      (Object.keys(input).length > 0
        ? JSON.stringify(input)
        : 'Complete the task using your instructions and available tools.')

    let sessionId: string | null = null
    let historyMessages: BaseMessage[] = []
    if (validated.memory_enabled && this.agentMemory) {
      sessionId =
        interpolatePrompt(validated.memory_session_key, input).trim() || 'default'
      historyMessages = await this.agentMemory.loadHistory({
        ownerId: ctx.ownerId,
        workflowId: ctx.workflowId,
        nodeId: ctx.nodeId,
        sessionId,
        windowSize: validated.memory_window,
      })
    }

    const initialMessages: BaseMessage[] = [
      ...(systemParts.length > 0 ? [new SystemMessage(systemParts.join('\n\n'))] : []),
      ...historyMessages,
      new HumanMessage(userContent),
    ]

    let iterations = 0
    const workflow = new StateGraph(MessagesAnnotation).addNode('agent', async (state) => {
      iterations += 1
      const response = await runnableModel.invoke(state.messages, {
        signal: AbortSignal.timeout(45_000),
      })
      return { messages: [response] }
    })

    if (tools.length > 0) {
      const toolByName = new Map(tools.map((tool) => [tool.name, tool]))
      workflow
        .addNode('tools', async (state) => {
          const lastMessage = state.messages[state.messages.length - 1]
          const toolCalls =
            lastMessage instanceof AIMessage && Array.isArray(lastMessage.tool_calls)
              ? lastMessage.tool_calls
              : []

          const toolMessages: ToolMessage[] = []
          for (const call of toolCalls) {
            const tool = toolByName.get(call.name)
            const toolCallId = call.id ?? call.name
            if (!tool) {
              toolMessages.push(
                new ToolMessage({
                  tool_call_id: toolCallId,
                  name: call.name,
                  content: `Tool "${call.name}" is not enabled on this agent.`,
                }),
              )
              continue
            }
            try {
              const output = await tool.invoke(call.args)
              toolMessages.push(
                new ToolMessage({
                  tool_call_id: toolCallId,
                  name: call.name,
                  content: typeof output === 'string' ? output : JSON.stringify(output),
                }),
              )
            } catch (error) {
              const message = error instanceof Error ? error.message : String(error)
              toolMessages.push(
                new ToolMessage({
                  tool_call_id: toolCallId,
                  name: call.name,
                  content: `Tool error (${call.name}): ${message}`,
                }),
              )
            }
          }
          return { messages: toolMessages }
        })
        .addEdge(START, 'agent')
        .addConditionalEdges('agent', (state) => {
          const lastMessage = state.messages[state.messages.length - 1]
          if (
            lastMessage instanceof AIMessage &&
            Array.isArray(lastMessage.tool_calls) &&
            lastMessage.tool_calls.length > 0
          ) {
            return 'tools'
          }
          return END
        })
        .addEdge('tools', 'agent')
    } else {
      workflow.addEdge(START, 'agent').addEdge('agent', END)
    }

    const compiled = workflow.compile()
    const finalState = await compiled.invoke(
      { messages: initialMessages },
      {
        recursionLimit: validated.max_iterations * 2 + 2,
        signal: AbortSignal.timeout(120_000),
      },
    )

    const lastAi = findLastAiMessage(finalState.messages)
    const text = extractMessageText(lastAi?.content)
    const usage = summarizeLlmUsage(
      finalState.messages.filter((msg) => isAiMessage(msg)),
      validated.model,
    )

    let parsed: unknown = null
    if (validated.structured_output) {
      try {
        parsed = parseJsonResponse(text)
      } catch {
        throw new HttpDetailException(
          HttpStatus.BAD_GATEWAY,
          'Agent did not return valid JSON for structured_output',
        )
      }
    }

    if (validated.memory_enabled && this.agentMemory && sessionId) {
      await this.agentMemory.appendTurn({
        ownerId: ctx.ownerId,
        workflowId: ctx.workflowId,
        nodeId: ctx.nodeId,
        sessionId,
        humanContent: userContent,
        aiContent: text,
      })
    }

    return {
      output: {
        text,
        ...(validated.structured_output ? { parsed } : {}),
        model: validated.model,
        provider: credential.provider,
        structured_output: validated.structured_output,
        iterations,
        ...(sessionId ? { memory_session_id: sessionId, memory_turns_loaded: historyMessages.length / 2 } : {}),
        tools_used: stepTrace.map((step) => step.tool),
        steps: stepTrace,
        ...(usage ? { usage } : {}),
      },
      outputHandle: 'default',
      status: 'completed',
    }
  }
}
