import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Edge, Node } from '@xyflow/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import * as credentialsApi from '@/features/credentials/api'
import type { BuilderNodeData } from '@/features/workflows/builder/types'
import { createQueryWrapper } from '@/test/test-utils'

import { ApprovalConfigFields } from './ApprovalConfigFields'
import { ConditionConfigFields } from './ConditionConfigFields'
import { HttpConfigFields } from './HttpConfigFields'
import { NotifyConfigFields } from './NotifyConfigFields'

vi.mock('@/features/credentials/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/credentials/api')>()
  return {
    ...actual,
    listCredentials: vi.fn(),
  }
})

function renderWithProviders(ui: React.ReactNode) {
  const Wrapper = createQueryWrapper()
  return render(
    <MemoryRouter>
      <Wrapper>{ui}</Wrapper>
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
      config: { trigger_type: 'manual', default_input: { order_id: 'ORD-1' } },
    },
  },
  {
    id: 'target-1',
    type: 'workflow',
    position: { x: 0, y: 120 },
    data: {
      label: 'Step',
      type: 'notify',
      version: 1,
      config: { channel: 'email', to: '', subject: '', body: '' },
    },
  },
]

const sampleEdges: Edge[] = [{ id: 'e1', source: 'trigger-1', target: 'target-1' }]

describe('Remaining Node Config Panels', () => {
  beforeEach(() => {
    vi.mocked(credentialsApi.listCredentials).mockResolvedValue([
      {
        id: 'cred-1',
        name: 'API Key',
        provider: 'custom',
        created_at: '2026-11-29T10:00:00.000Z',
      },
    ])
  })

  it('edits Condition expression and inserts operator chips', async () => {
    const user = userEvent.setup()
    const onPatch = vi.fn()

    renderWithProviders(
      <ConditionConfigFields
        nodeId="target-1"
        config={{ expression: 'trigger.amount' }}
        nodes={sampleNodes}
        edges={sampleEdges}
        onPatch={onPatch}
      />,
    )

    await user.click(screen.getByRole('button', { name: '>' }))
    expect(onPatch).toHaveBeenCalledWith({ expression: 'trigger.amount > ' })
  })

  it('edits HTTP method, credential, and headers rows', async () => {
    const user = userEvent.setup()
    const onPatch = vi.fn()

    renderWithProviders(
      <HttpConfigFields
        nodeId="target-1"
        config={{ url: 'https://api.example.com', method: 'GET', headers: {}, body: null }}
        nodes={sampleNodes}
        edges={sampleEdges}
        onPatch={onPatch}
      />,
    )

    await user.selectOptions(screen.getByLabelText('Method'), 'POST')
    expect(onPatch).toHaveBeenCalledWith({ method: 'POST' })

    await user.click(screen.getByRole('button', { name: /Add header/i }))
    expect(onPatch).toHaveBeenCalledWith({ headers: { '': '' } })
  })

  it('edits Approval message and assignee', async () => {
    const user = userEvent.setup()
    const onPatch = vi.fn()

    renderWithProviders(
      <ApprovalConfigFields
        nodeId="target-1"
        config={{ message: 'Approve?', assignee: null }}
        nodes={sampleNodes}
        edges={sampleEdges}
        onPatch={onPatch}
      />,
    )

    await user.type(screen.getByLabelText('Assignee (optional)'), 'a')
    expect(onPatch).toHaveBeenCalledWith({ assignee: 'a' })
  })

  it('switches Notify channel labels dynamically', async () => {
    const user = userEvent.setup()
    const onPatch = vi.fn()

    renderWithProviders(
      <NotifyConfigFields
        nodeId="target-1"
        config={{ channel: 'webhook', to: '', subject: '', body: '' }}
        nodes={sampleNodes}
        edges={sampleEdges}
        onPatch={onPatch}
      />,
    )

    expect(screen.getByLabelText('Webhook URL')).toBeInTheDocument()
    await user.selectOptions(screen.getByLabelText('Channel'), 'slack')
    expect(onPatch).toHaveBeenCalledWith({ channel: 'slack' })
  })
})
