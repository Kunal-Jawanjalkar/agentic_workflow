import { ConfigService } from '@nestjs/config'

import { HttpDetailException } from '../common/http-detail.exception'
import { EnvironmentVariables } from '../config/env'
import { CredentialsService } from '../credentials/credentials.service'
import { PrismaService } from '../prisma/prisma.service'

import { ApprovalNodeExecutor } from './approval-node'
import { ConditionNodeExecutor, evaluateConditionExpression } from './condition-node'
import { HttpNodeExecutor } from './http-node'
import { NodeExecutionContext } from './node.types'
import { NotifyNodeExecutor } from './notify-node'

describe('ConditionNodeExecutor', () => {
  const executor = new ConditionNodeExecutor()
  const baseCtx: NodeExecutionContext = {
    ownerId: 'user-1',
    workflowId: 'wf-1',
    executionId: 'run-1',
    nodeId: 'cond-1',
    input: {
      parsed: { urgent: true, score: 85 },
      text: 'Customer asks for urgent refund',
      trigger: { amount: 150 },
    },
  }

  it('evaluates comparisons, logical ops, contains, and returns yes/no branch', async () => {
    expect(
      evaluateConditionExpression(
        'parsed.urgent == true && trigger.amount > 100 && text contains "refund"',
        baseCtx.input,
      ),
    ).toBe(true)

    const yesRes = await executor.execute(
      { expression: '{{ parsed.score }} >= 80' },
      baseCtx,
    )
    expect(yesRes).toMatchObject({
      status: 'completed',
      outputHandle: 'yes',
      output: { result: true, branch: 'yes' },
    })

    const noRes = await executor.execute({ expression: 'trigger.amount < 50' }, baseCtx)
    expect(noRes).toMatchObject({
      status: 'completed',
      outputHandle: 'no',
      output: { result: false, branch: 'no' },
    })
  })

  it('rejects empty or invalid condition syntax', () => {
    expect(() => executor.validateConfig({ expression: '' })).toThrow(HttpDetailException)
    expect(() => executor.validateConfig({ expression: '(parsed.urgent == true' })).toThrow(
      HttpDetailException,
    )
  })
})

describe('HttpNodeExecutor', () => {
  const credentialsService = {
    getSecretWithProviderForOwner: jest.fn(),
  }
  const executor = new HttpNodeExecutor(credentialsService as unknown as CredentialsService)
  const originalFetch = global.fetch

  beforeEach(() => {
    jest.clearAllMocks()
  })

  afterEach(() => {
    global.fetch = originalFetch
  })

  it('executes public HTTP request with interpolated URL, Bearer credential, and JSON parsing', async () => {
    credentialsService.getSecretWithProviderForOwner.mockResolvedValue({
      id: 'cred-1',
      name: 'API Token',
      provider: 'custom',
      secret: { apiKey: 'secret-tok' },
    })
    const fetchMock = jest.fn().mockResolvedValue(
      new Response(JSON.stringify({ ok: true, id: 42 }), {
        status: 201,
        headers: { 'content-type': 'application/json' },
      }),
    )
    global.fetch = fetchMock as unknown as typeof fetch

    const res = await executor.execute(
      {
        url: 'https://api.example.com/orders/{{ trigger.id }}',
        method: 'POST',
        credential_label: 'API Token',
        headers: { 'x-env': 'prod' },
        body: '{"name":"{{ trigger.name }}"}',
      },
      {
        ownerId: 'user-1',
        workflowId: 'wf-1',
        executionId: 'run-1',
        nodeId: 'http-1',
        input: { trigger: { id: '99', name: 'Widget' } },
      },
    )

    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.example.com/orders/99',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          'x-env': 'prod',
          Authorization: 'Bearer secret-tok',
          'Content-Type': 'application/json',
        }),
        body: '{"name":"Widget"}',
      }),
    )
    expect(res.output).toMatchObject({
      status: 201,
      ok: true,
      data: { ok: true, id: 42 },
    })
  })

  it('blocks private/localhost URLs via SSRF check', async () => {
    await expect(
      executor.execute(
        {
          url: 'http://127.0.0.1:8000/admin',
          method: 'GET',
          headers: {},
          body: null,
        },
        {
          ownerId: 'user-1',
          workflowId: 'wf-1',
          executionId: 'run-1',
          nodeId: 'http-1',
          input: {},
        },
      ),
    ).rejects.toThrow(HttpDetailException)
  })
})

describe('ApprovalNodeExecutor', () => {
  it('creates an ApprovalRequest record and pauses run with waiting_approval', async () => {
    const prisma = {
      approvalRequest: {
        create: jest.fn().mockResolvedValue({ id: 'apr-1' }),
      },
    }
    const executor = new ApprovalNodeExecutor(prisma as unknown as PrismaService)

    const res = await executor.execute(
      { message: 'Approve order {{ trigger.order_id }}?', assignee: 'ops@example.com' },
      {
        ownerId: 'user-1',
        workflowId: 'wf-1',
        workflowVersionId: 'ver-1',
        executionId: 'run-1',
        nodeId: 'approval-1',
        nodeRunId: 'nr-1',
        input: { trigger: { order_id: 'ORD-7' } },
      },
    )

    expect(prisma.approvalRequest.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        owner_id: 'user-1',
        workflow_id: 'wf-1',
        run_id: 'run-1',
        node_run_id: 'nr-1',
        node_id: 'approval-1',
        message: 'Approve order ORD-7?',
        assignee: 'ops@example.com',
        status: 'pending',
      }),
    })
    expect(res).toEqual({
      output: {
        status: 'waiting_approval',
        approval_id: 'apr-1',
        message: 'Approve order ORD-7?',
        assignee: 'ops@example.com',
      },
      outputHandle: 'default',
      status: 'waiting_approval',
    })
  })
})

describe('NotifyNodeExecutor', () => {
  const executor = new NotifyNodeExecutor()
  const originalFetch = global.fetch

  afterEach(() => {
    global.fetch = originalFetch
  })

  it('sends webhook notifications via POST and records simulated email delivery', async () => {
    const fetchMock = jest.fn().mockResolvedValue(new Response('ok', { status: 200 }))
    global.fetch = fetchMock as unknown as typeof fetch

    const webhookRes = await executor.execute(
      {
        channel: 'webhook',
        to: 'https://hooks.example.com/events',
        subject: 'Alert',
        body: 'Order {{ trigger.id }} ready',
      },
      {
        ownerId: 'user-1',
        workflowId: 'wf-1',
        executionId: 'run-1',
        nodeId: 'notify-1',
        input: { trigger: { id: '55' } },
      },
    )
    expect(webhookRes.output).toMatchObject({
      channel: 'webhook',
      delivery_status: 'sent',
      status: 200,
    })

    const emailRes = await executor.execute(
      {
        channel: 'email',
        to: 'ops@example.com',
        subject: 'Ticket {{ trigger.id }}',
        body: 'Needs review',
      },
      {
        ownerId: 'user-1',
        workflowId: 'wf-1',
        executionId: 'run-1',
        nodeId: 'notify-2',
        input: { trigger: { id: 'T-9' } },
      },
    )
    expect(emailRes.output).toMatchObject({
      channel: 'email',
      delivery_status: 'simulated',
      to: 'ops@example.com',
      subject: 'Ticket T-9',
    })
  })

  it('sends live email via Resend when RESEND_API_KEY and RESEND_FROM_EMAIL are configured via ConfigService', async () => {
    const config = {
      get: jest.fn((key: string) => {
        if (key === 'RESEND_API_KEY') return 're_test_123'
        if (key === 'RESEND_FROM_EMAIL') return 'noreply@example.com'
        return undefined
      }),
    }
    const configuredExecutor = new NotifyNodeExecutor(
      undefined,
      config as unknown as ConfigService<EnvironmentVariables, true>,
    )
    const fetchMock = jest.fn().mockResolvedValue(new Response('{"id":"email_1"}', { status: 200 }))
    global.fetch = fetchMock as unknown as typeof fetch

    const res = await configuredExecutor.execute(
      {
        channel: 'email',
        to: 'ops@example.com',
        subject: 'Alert',
        body: 'Hello from workflow',
      },
      {
        ownerId: 'user-1',
        workflowId: 'wf-1',
        executionId: 'run-1',
        nodeId: 'notify-3',
        input: {},
      },
    )

    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.resend.com/emails',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: 'Bearer re_test_123',
        }),
      }),
    )
    expect(res.output).toMatchObject({
      channel: 'email',
      delivery_status: 'sent',
      status: 200,
    })
  })
})
