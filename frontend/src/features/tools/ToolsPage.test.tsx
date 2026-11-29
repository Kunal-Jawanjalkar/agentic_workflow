import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import * as credentialsApi from '@/features/credentials/api'
import * as toolsApi from '@/features/tools/api'
import { createQueryWrapper } from '@/test/test-utils'

import { ToolsPage } from './ToolsPage'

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
    createCustomTool: vi.fn(),
    updateCustomTool: vi.fn(),
    deleteCustomTool: vi.fn(),
  }
})

function renderPage() {
  const Wrapper = createQueryWrapper()
  return render(
    <MemoryRouter>
      <Wrapper>
        <ToolsPage />
      </Wrapper>
    </MemoryRouter>,
  )
}

describe('ToolsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(credentialsApi.listCredentials).mockResolvedValue([])
  })

  it('shows empty state and creates a new custom HTTP tool', async () => {
    const user = userEvent.setup()
    vi.mocked(toolsApi.listCustomTools)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          id: 'tool-1',
          name: 'lookup_order',
          description: 'Fetch order status',
          kind: 'http',
          input_schema: {
            type: 'object',
            properties: { query: { type: 'string', description: 'Lookup value' } },
            required: ['query'],
            additionalProperties: false,
          },
          config: { url: 'https://api.example.com/orders?q={{query}}', method: 'GET' },
          created_at: '2026-11-28T10:00:00.000Z',
          updated_at: '2026-11-28T10:00:00.000Z',
        },
      ])
    vi.mocked(toolsApi.createCustomTool).mockResolvedValue({
      id: 'tool-1',
      name: 'lookup_order',
      description: 'Fetch order status',
      kind: 'http',
      input_schema: { type: 'object', properties: {} },
      config: { url: 'https://api.example.com/orders?q={{query}}', method: 'GET' },
      created_at: '2026-11-28T10:00:00.000Z',
      updated_at: '2026-11-28T10:00:00.000Z',
    })

    renderPage()

    expect(await screen.findByText('No custom tools yet')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /new tool/i }))
    await user.type(screen.getByLabelText('Tool name'), 'lookup_order')
    await user.type(screen.getByLabelText('Description (shown to the Agent)'), 'Fetch order status')
    await user.type(
      screen.getByLabelText('URL template'),
      'https://api.example.com/orders?q={{{{query}}',
    )
    await user.click(screen.getByRole('button', { name: 'Add header' }))
    await user.type(screen.getByLabelText('Header name'), 'x-tenant-id')
    await user.type(screen.getByLabelText('Header value'), 'acme-corp')
    await user.click(screen.getByRole('button', { name: 'Save tool' }))

    expect(toolsApi.createCustomTool).toHaveBeenCalledWith({
      name: 'lookup_order',
      description: 'Fetch order status',
      input_schema: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Lookup value' },
        },
        required: ['query'],
        additionalProperties: false,
      },
      config: {
        method: 'GET',
        url: 'https://api.example.com/orders?q={{query}}',
        headers: {
          'x-tenant-id': 'acme-corp',
        },
      },
    })
    expect(await screen.findByText('lookup_order')).toBeInTheDocument()
  })

  it('deletes an existing custom tool', async () => {
    const user = userEvent.setup()
    vi.mocked(toolsApi.listCustomTools).mockResolvedValue([
      {
        id: 'tool-1',
        name: 'lookup_order',
        description: 'Fetch order status',
        kind: 'http',
        input_schema: { type: 'object', properties: {} },
        config: { url: 'https://api.example.com/orders', method: 'GET' },
        created_at: '2026-11-28T10:00:00.000Z',
        updated_at: '2026-11-28T10:00:00.000Z',
      },
    ])
    vi.mocked(toolsApi.deleteCustomTool).mockResolvedValue()

    renderPage()

    const delBtn = await screen.findByRole('button', { name: 'Delete lookup_order' })
    await user.click(delBtn)

    expect(toolsApi.deleteCustomTool).toHaveBeenCalledWith('tool-1')
  })

  it('edits and updates an existing custom HTTP tool', async () => {
    const user = userEvent.setup()
    vi.mocked(toolsApi.listCustomTools).mockResolvedValue([
      {
        id: 'tool-1',
        name: 'lookup_order',
        description: 'Fetch order status',
        kind: 'http',
        input_schema: {
          type: 'object',
          properties: {
            order_id: { type: 'string', description: 'Order identifier' },
          },
          required: ['order_id'],
          additionalProperties: false,
        },
        config: {
          url: 'https://api.example.com/orders/{{order_id}}',
          method: 'GET',
          headers: { 'x-api-key': 'old-token' },
        },
        created_at: '2026-11-28T10:00:00.000Z',
        updated_at: '2026-11-28T10:00:00.000Z',
      },
    ])
    vi.mocked(toolsApi.updateCustomTool).mockResolvedValue({
      id: 'tool-1',
      name: 'lookup_order_v2',
      description: 'Fetch detailed order status',
      kind: 'http',
      input_schema: {
        type: 'object',
        properties: {
          order_id: { type: 'string', description: 'Order identifier' },
        },
        required: ['order_id'],
        additionalProperties: false,
      },
      config: {
        url: 'https://api.example.com/v2/orders/{{order_id}}',
        method: 'POST',
        headers: { 'x-api-key': 'new-token' },
        body_template: '{"id":"{{order_id}}"}',
      },
      created_at: '2026-11-28T10:00:00.000Z',
      updated_at: '2026-11-29T10:00:00.000Z',
    })

    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Edit lookup_order' }))

    const nameInput = screen.getByLabelText('Tool name')
    expect(nameInput).toHaveValue('lookup_order')
    expect(screen.getByLabelText('Header name')).toHaveValue('x-api-key')
    expect(screen.getByLabelText('Header value')).toHaveValue('old-token')

    await user.clear(nameInput)
    await user.type(nameInput, 'lookup_order_v2')

    const descInput = screen.getByLabelText('Description (shown to the Agent)')
    await user.clear(descInput)
    await user.type(descInput, 'Fetch detailed order status')

    await user.selectOptions(screen.getByLabelText('Method'), 'POST')

    const urlInput = screen.getByLabelText('URL template')
    await user.clear(urlInput)
    await user.type(urlInput, 'https://api.example.com/v2/orders/{{{{order_id}}')

    const headerValueInput = screen.getByLabelText('Header value')
    await user.clear(headerValueInput)
    await user.type(headerValueInput, 'new-token')

    fireEvent.change(screen.getByLabelText('JSON Body template (optional)'), {
      target: { value: '{"id":"{{order_id}}"}' },
    })

    await user.click(screen.getByRole('button', { name: 'Update tool' }))

    expect(toolsApi.updateCustomTool).toHaveBeenCalledWith('tool-1', {
      name: 'lookup_order_v2',
      description: 'Fetch detailed order status',
      input_schema: {
        type: 'object',
        properties: {
          order_id: { type: 'string', description: 'Order identifier' },
        },
        required: ['order_id'],
        additionalProperties: false,
      },
      config: {
        url: 'https://api.example.com/v2/orders/{{order_id}}',
        method: 'POST',
        headers: { 'x-api-key': 'new-token' },
        body_template: '{"id":"{{order_id}}"}',
      },
    })
  })
})
