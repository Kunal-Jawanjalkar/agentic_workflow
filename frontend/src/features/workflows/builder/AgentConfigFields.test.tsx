import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Edge, Node } from '@xyflow/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import * as credentialsApi from '@/features/credentials/api'
import * as knowledgeApi from '@/features/knowledge/api'
import * as toolsApi from '@/features/tools/api'
import type { BuilderNodeData } from '@/features/workflows/builder/types'
import { createQueryWrapper } from '@/test/test-utils'

import { AgentConfigFields } from './AgentConfigFields'

vi.mock('@/features/credentials/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/credentials/api')>()
  return {
    ...actual,
    listCredentials: vi.fn(),
  }
})

vi.mock('@/features/tools/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/tools/api')>()
  return {
    ...actual,
    listCustomTools: vi.fn(),
  }
})

vi.mock('@/features/knowledge/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/knowledge/api')>()
  return {
    ...actual,
    listKnowledgeBases: vi.fn(),
  }
})

function renderWithProviders(ui: React.ReactNode) {
  const QueryWrapper = createQueryWrapper()
  return render(
    <MemoryRouter>
      <QueryWrapper>{ui}</QueryWrapper>
    </MemoryRouter>,
  )
}

const sampleNodes: Node<BuilderNodeData>[] = [
  {
    id: 'trigger-1',
    type: 'workflow',
    position: { x: 0, y: 0 },
    data: {
      label: 'Trigger',
      type: 'trigger',
      version: 1,
      config: { trigger_type: 'manual', default_input: { topic: 'tigers' } },
    },
  },
  {
    id: 'agent-1',
    type: 'workflow',
    position: { x: 0, y: 120 },
    data: {
      label: 'Agent',
      type: 'agent',
      version: 1,
      config: {
        credential_label: '',
        model: 'gemini-3.5-flash',
        system_prompt: '',
        prompt: '',
        tools: [],
        max_iterations: 5,
        structured_output: false,
      },
    },
  },
]

const sampleEdges: Edge[] = [{ id: 'e1', source: 'trigger-1', target: 'agent-1' }]

const agentSchema = {
  properties: {
    tools: {
      type: 'array',
      items: { type: 'string', enum: ['get_current_time', 'calculator', 'http_request'] },
    },
  },
}

describe('AgentConfigFields', () => {
  beforeEach(() => {
    vi.mocked(credentialsApi.listCredentials).mockResolvedValue([
      {
        id: 'cred-1',
        name: 'OpenAI Key',
        provider: 'openai',
        created_at: '2026-11-28T10:00:00.000Z',
      },
      {
        id: 'cred-2',
        name: 'Gemini Key',
        provider: 'google',
        created_at: '2026-11-28T10:00:00.000Z',
      },
    ])
    vi.mocked(toolsApi.listCustomTools).mockResolvedValue([
      {
        id: 'tool-1',
        name: 'lookup_order',
        description: 'Fetch order details',
        kind: 'http',
        input_schema: { type: 'object', properties: {} },
        config: { url: 'https://api.example.com/orders', method: 'GET' },
        created_at: '2026-11-28T10:00:00.000Z',
        updated_at: '2026-11-28T10:00:00.000Z',
      },
    ])
    vi.mocked(knowledgeApi.listKnowledgeBases).mockResolvedValue([
      {
        id: 'kb-1',
        name: 'Support FAQ',
        description: null,
        credential_label: 'Gemini Key',
        embedding_model: 'gemini-embedding-001',
        document_count: 3,
        chunk_count: 12,
        created_at: '2026-11-28T10:00:00.000Z',
        updated_at: '2026-11-28T10:00:00.000Z',
      },
    ])
  })

  it('renders Credential & Model dropdowns and defaults model when changing provider', async () => {
    const user = userEvent.setup()
    const onPatch = vi.fn()

    renderWithProviders(
      <AgentConfigFields
        nodeId="agent-1"
        configSchema={agentSchema}
        config={{
          credential_label: '',
          model: 'gemini-3.5-flash',
          system_prompt: '',
          prompt: '',
          tools: [],
          max_iterations: 5,
          structured_output: false,
        }}
        nodes={sampleNodes}
        edges={sampleEdges}
        onPatch={onPatch}
      />,
    )

    const credentialSelect = await screen.findByLabelText('Credential')
    await screen.findByRole('option', { name: 'OpenAI Key (OpenAI)' })
    await user.selectOptions(credentialSelect, 'OpenAI Key')

    expect(onPatch).toHaveBeenCalledWith({
      credential_label: 'OpenAI Key',
      model: 'gpt-4o-mini',
    })
  })

  it('toggles tools, updates system prompt, inserts upstream input, and toggles structured output', async () => {
    const user = userEvent.setup()
    const onPatch = vi.fn()

    renderWithProviders(
      <AgentConfigFields
        nodeId="agent-1"
        configSchema={agentSchema}
        config={{
          credential_label: 'Gemini Key',
          model: 'gemini-3.5-flash',
          system_prompt: '',
          prompt: 'Research: ',
          tools: ['calculator'],
          max_iterations: 5,
          structured_output: false,
        }}
        nodes={sampleNodes}
        edges={sampleEdges}
        onPatch={onPatch}
      />,
    )

    await user.click(screen.getByLabelText(/Current Time/i))
    expect(onPatch).toHaveBeenCalledWith({ tools: ['calculator', 'get_current_time'] })

    await user.click(screen.getByRole('button', { name: '{{ trigger.topic }}' }))
    expect(onPatch).toHaveBeenCalledWith({ prompt: 'Research: {{ trigger.topic }}' })

    await user.click(screen.getByRole('button', { name: 'Off' }))
    expect(onPatch).toHaveBeenCalledWith({ structured_output: true })
  })

  it('toggles custom tools, RAG knowledge bases, and chat memory settings', async () => {
    const user = userEvent.setup()
    const onPatch = vi.fn()

    renderWithProviders(
      <AgentConfigFields
        nodeId="agent-1"
        configSchema={agentSchema}
        config={{
          credential_label: 'Gemini Key',
          model: 'gemini-3.5-flash',
          system_prompt: '',
          prompt: 'Help user',
          tools: [],
          custom_tool_ids: [],
          knowledge_base_ids: ['kb-1'],
          rag_top_k: 4,
          memory_enabled: true,
          memory_session_key: 'default',
          memory_window: 10,
          max_iterations: 5,
          structured_output: false,
        }}
        nodes={sampleNodes}
        edges={sampleEdges}
        onPatch={onPatch}
      />,
    )

    await user.click(await screen.findByLabelText(/lookup_order/i))
    expect(onPatch).toHaveBeenCalledWith({ custom_tool_ids: ['tool-1'] })

    await user.click(await screen.findByLabelText(/Support FAQ/i))
    expect(onPatch).toHaveBeenCalledWith({ knowledge_base_ids: [] })

    expect(screen.getByLabelText('RAG Top K Chunks')).toHaveValue(4)
    expect(screen.getByLabelText('Session Key')).toHaveValue('default')
    expect(screen.getByLabelText('History Window (turns)')).toHaveValue(10)

    await user.click(screen.getByRole('button', { name: 'Toggle chat memory' }))
    expect(onPatch).toHaveBeenCalledWith({ memory_enabled: false })
  })

  it('supports entering a custom model name in Agent node config', async () => {
    const user = userEvent.setup()
    const onPatch = vi.fn()

    renderWithProviders(
      <AgentConfigFields
        nodeId="agent-1"
        configSchema={agentSchema}
        config={{
          credential_label: 'Gemini Key',
          model: 'gemini-2.5-pro-custom',
          system_prompt: '',
          prompt: '',
          tools: [],
          max_iterations: 5,
          structured_output: false,
        }}
        nodes={sampleNodes}
        edges={sampleEdges}
        onPatch={onPatch}
      />,
    )

    expect(await screen.findByLabelText('Model')).toHaveValue('__custom__')
    const customInput = screen.getByLabelText('Custom model name')
    expect(customInput).toHaveValue('gemini-2.5-pro-custom')

    await user.type(customInput, '2')
    expect(onPatch).toHaveBeenCalledWith({ model: 'gemini-2.5-pro-custom2' })
  })
})
