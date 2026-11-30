import type { BaseChatModel } from '@langchain/core/language_models/chat_models'
import { AIMessage, HumanMessage } from '@langchain/core/messages'

import { HttpDetailException } from '../common/http-detail.exception'
import { CredentialsService } from '../credentials/credentials.service'

import { AgentMemoryService } from './agent-memory.service'
import { AgentNodeConfig, AgentNodeExecutor } from './agent-node'
import { AgentToolsService } from './agent-tools.service'
import { NodeExecutionContext } from './node.types'

class TestableAgentNodeExecutor extends AgentNodeExecutor {
  mockModel!: BaseChatModel

  protected override async createChatModel(): Promise<BaseChatModel> {
    return this.mockModel
  }
}

describe('AgentNodeExecutor', () => {
  const credentialsService = {
    getSecretWithProviderForOwner: jest.fn(),
  }

  const agentMemory = {
    loadHistory: jest.fn(),
    appendTurn: jest.fn(),
  }

  let agentTools: AgentToolsService
  let executor: TestableAgentNodeExecutor

  const baseCtx: NodeExecutionContext = {
    ownerId: 'user-1',
    workflowId: 'wf-1',
    executionId: 'run-1',
    nodeId: 'agent-1',
    input: {
      trigger: { query: 'What is 6 * 7?', session_id: 'chat-7' },
    },
  }

  const baseConfig: AgentNodeConfig = {
    credential_label: 'Gemini Key',
    model: 'gemini-3.5-flash',
    system_prompt: 'Be concise.',
    prompt: 'Solve {{ trigger.query }}',
    tools: ['calculator'],
    custom_tool_ids: [],
    knowledge_base_ids: [],
    rag_top_k: 4,
    memory_enabled: false,
    memory_session_key: 'default',
    memory_window: 10,
    max_iterations: 4,
    structured_output: false,
  }

  beforeEach(() => {
    jest.clearAllMocks()
    agentTools = new AgentToolsService()
    executor = new TestableAgentNodeExecutor(
      credentialsService as unknown as CredentialsService,
      agentTools,
      agentMemory as unknown as AgentMemoryService,
    )
  })

  it('validates config including tools, RAG, memory, and max_iterations bounds', () => {
    expect(() => executor.validateConfig({})).toThrow(HttpDetailException)
    expect(() =>
      executor.validateConfig({ model: 'gemini-3.5-flash', max_iterations: 0 }),
    ).toThrow(HttpDetailException)
    expect(() =>
      executor.validateConfig({ model: 'gemini-3.5-flash', max_iterations: 25 }),
    ).toThrow(HttpDetailException)
    expect(() =>
      executor.validateConfig({ model: 'gemini-3.5-flash', rag_top_k: 99 }),
    ).toThrow(HttpDetailException)
    expect(() =>
      executor.validateConfig({ model: 'gemini-3.5-flash', memory_window: 0 }),
    ).toThrow(HttpDetailException)

    expect(
      executor.validateConfig({
        credential_label: 'Gemini Key',
        model: 'gemini-3.5-flash',
        system_prompt: 'Be concise.',
        prompt: 'Solve {{ trigger.query }}',
        tools: ['calculator'],
        custom_tool_ids: ['11111111-1111-4111-8111-111111111111'],
        knowledge_base_ids: ['22222222-2222-4222-8222-222222222222'],
        rag_top_k: 6,
        memory_enabled: true,
        memory_session_key: '{{ trigger.session_id }}',
        memory_window: 15,
        max_iterations: 4,
        structured_output: true,
      }),
    ).toEqual({
      credential_label: 'Gemini Key',
      model: 'gemini-3.5-flash',
      system_prompt: 'Be concise.',
      prompt: 'Solve {{ trigger.query }}',
      tools: ['calculator'],
      custom_tool_ids: ['11111111-1111-4111-8111-111111111111'],
      knowledge_base_ids: ['22222222-2222-4222-8222-222222222222'],
      rag_top_k: 6,
      memory_enabled: true,
      memory_session_key: '{{ trigger.session_id }}',
      memory_window: 15,
      max_iterations: 4,
      structured_output: true,
    })
  })

  it('runs a multi-step LangGraph tool loop using bound tools and returns step traces', async () => {
    credentialsService.getSecretWithProviderForOwner.mockResolvedValue({
      id: 'cred-1',
      name: 'Gemini Key',
      provider: 'google',
      secret: { apiKey: 'test-key' },
    })

    const invokeMock = jest
      .fn()
      .mockResolvedValueOnce(
        new AIMessage({
          content: '',
          tool_calls: [{ id: 'call-1', name: 'calculator', args: { expression: '6 * 7' } }],
        }),
      )
      .mockResolvedValueOnce(new AIMessage('The answer is 42.'))

    const bindToolsMock = jest.fn().mockReturnValue({ invoke: invokeMock })
    executor.mockModel = {
      invoke: invokeMock,
      bindTools: bindToolsMock,
    } as unknown as BaseChatModel

    const result = await executor.execute(
      {
        ...baseConfig,
        system_prompt: 'Use calculator for math.',
        prompt: 'Answer: {{ trigger.query }}',
        max_iterations: 5,
      },
      baseCtx,
    )

    expect(bindToolsMock).toHaveBeenCalledTimes(1)
    expect(invokeMock).toHaveBeenCalledTimes(2)
    expect(result).toMatchObject({
      status: 'completed',
      outputHandle: 'default',
      output: {
        text: 'The answer is 42.',
        model: 'gemini-3.5-flash',
        provider: 'google',
        iterations: 2,
        tools_used: ['calculator'],
      },
    })
    expect((result.output.steps as unknown[])).toHaveLength(1)
  })

  it('loads and appends conversation memory when memory_enabled is true', async () => {
    credentialsService.getSecretWithProviderForOwner.mockResolvedValue({
      id: 'cred-1',
      name: 'Gemini Key',
      provider: 'google',
      secret: { apiKey: 'test-key' },
    })
    agentMemory.loadHistory.mockResolvedValue([
      new HumanMessage('My name is Kunal.'),
      new AIMessage('Nice to meet you, Kunal!'),
    ])
    const invokeMock = jest.fn().mockResolvedValue(new AIMessage('Your name is Kunal.'))
    executor.mockModel = { invoke: invokeMock } as unknown as BaseChatModel

    const result = await executor.execute(
      {
        ...baseConfig,
        tools: [],
        prompt: 'What is my name?',
        memory_enabled: true,
        memory_session_key: '{{ trigger.session_id }}',
        memory_window: 8,
      },
      baseCtx,
    )

    expect(agentMemory.loadHistory).toHaveBeenCalledWith({
      ownerId: 'user-1',
      workflowId: 'wf-1',
      nodeId: 'agent-1',
      sessionId: 'chat-7',
      windowSize: 8,
    })
    const sentMessages = invokeMock.mock.calls[0][0] as unknown[]
    expect(sentMessages).toHaveLength(4) // System + 2 history + current HumanMessage
    expect(agentMemory.appendTurn).toHaveBeenCalledWith({
      ownerId: 'user-1',
      workflowId: 'wf-1',
      nodeId: 'agent-1',
      sessionId: 'chat-7',
      humanContent: 'What is my name?',
      aiContent: 'Your name is Kunal.',
    })
    expect(result.output).toMatchObject({
      text: 'Your name is Kunal.',
      memory_session_id: 'chat-7',
    })
  })

  it('binds custom HTTP tools and RAG knowledge search tool when configured', async () => {
    credentialsService.getSecretWithProviderForOwner.mockResolvedValue({
      id: 'cred-1',
      name: 'OpenAI Key',
      provider: 'openai',
      secret: { apiKey: 'sk-test' },
    })
    const customSpy = jest
      .spyOn(agentTools, 'createCustomHttpTools')
      .mockResolvedValue([{ name: 'lookup_order', invoke: jest.fn() }] as never)
    const ragSpy = jest
      .spyOn(agentTools, 'createRagSearchTool')
      .mockReturnValue([{ name: 'search_knowledge_base', invoke: jest.fn() }] as never)

    const invokeMock = jest.fn().mockResolvedValue(new AIMessage('Done.'))
    const bindToolsMock = jest.fn().mockReturnValue({ invoke: invokeMock })
    executor.mockModel = { invoke: invokeMock, bindTools: bindToolsMock } as unknown as BaseChatModel

    await executor.execute(
      {
        ...baseConfig,
        tools: [],
        custom_tool_ids: ['11111111-1111-4111-8111-111111111111'],
        knowledge_base_ids: ['22222222-2222-4222-8222-222222222222'],
        rag_top_k: 6,
      },
      baseCtx,
    )

    expect(customSpy).toHaveBeenCalledWith(
      'user-1',
      ['11111111-1111-4111-8111-111111111111'],
      expect.any(Array),
    )
    expect(ragSpy).toHaveBeenCalledWith(
      'user-1',
      ['22222222-2222-4222-8222-222222222222'],
      6,
      expect.any(Array),
    )
    expect(bindToolsMock).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ name: 'lookup_order' }),
        expect.objectContaining({ name: 'search_knowledge_base' }),
      ]),
    )
  })

  it('parses structured_output JSON from final agent response', async () => {
    credentialsService.getSecretWithProviderForOwner.mockResolvedValue({
      id: 'cred-1',
      name: 'OpenAI Key',
      provider: 'openai',
      secret: { apiKey: 'sk-test' },
    })

    const invokeMock = jest
      .fn()
      .mockResolvedValue(new AIMessage('{"answer":42,"verified":true}'))
    executor.mockModel = { invoke: invokeMock } as unknown as BaseChatModel

    const result = await executor.execute(
      {
        ...baseConfig,
        credential_label: 'OpenAI Key',
        model: 'gpt-4o-mini',
        system_prompt: 'Return JSON.',
        prompt: 'Solve {{ trigger.query }}',
        tools: [],
        max_iterations: 3,
        structured_output: true,
      },
      baseCtx,
    )

    expect(result.output).toMatchObject({
      parsed: { answer: 42, verified: true },
      iterations: 1,
      tools_used: [],
    })
  })

  it('accumulates token usage and estimated USD cost across agent loop steps', async () => {
    credentialsService.getSecretWithProviderForOwner.mockResolvedValue({
      id: 'cred-1',
      name: 'OpenAI Key',
      provider: 'openai',
      secret: { apiKey: 'sk-test' },
    })

    const invokeMock = jest
      .fn()
      .mockResolvedValueOnce(
        new AIMessage({
          content: '',
          tool_calls: [{ id: 'call-1', name: 'calculator', args: { expression: '2 + 2' } }],
          usage_metadata: { input_tokens: 1000, output_tokens: 200, total_tokens: 1200 },
        }),
      )
      .mockResolvedValueOnce(
        new AIMessage({
          content: 'Result is 4.',
          usage_metadata: { input_tokens: 1500, output_tokens: 300, total_tokens: 1800 },
        }),
      )

    const bindToolsMock = jest.fn().mockReturnValue({ invoke: invokeMock })
    executor.mockModel = {
      invoke: invokeMock,
      bindTools: bindToolsMock,
    } as unknown as BaseChatModel

    const result = await executor.execute(
      {
        ...baseConfig,
        credential_label: 'OpenAI Key',
        model: 'gpt-4o-mini',
        tools: ['calculator'],
      },
      baseCtx,
    )

    expect(result.output.usage).toEqual({
      input_tokens: 2500,
      output_tokens: 500,
      total_tokens: 3000,
      cost_usd: 0.000675,
    })
  })
})
