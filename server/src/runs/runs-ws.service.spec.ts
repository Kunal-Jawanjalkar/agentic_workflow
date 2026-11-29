import { ConfigService } from '@nestjs/config'
import { IncomingMessage } from 'node:http'
import { Duplex } from 'node:stream'
import { WebSocket } from 'ws'

import { AuthService } from '../auth/auth.service'
import { SecurityService } from '../auth/security.service'
import { EnvironmentVariables } from '../config/env'
import { RunEventsService } from '../engine/run-events.service'

import { RUNS_WS_PATH, RunsWebSocketService } from './runs-ws.service'

function createMockSocket() {
  const socket = {
    write: jest.fn(),
    destroy: jest.fn(),
  }
  return socket as unknown as Duplex & { write: jest.Mock; destroy: jest.Mock }
}

describe('RunsWebSocketService', () => {
  const security = {
    verifyAccessToken: jest.fn(),
  }
  const authService = {
    getUserById: jest.fn(),
  }
  const config = {
    get: jest.fn().mockReturnValue('http://localhost:5173'),
  }
  const runEvents = {
    subscribe: jest.fn().mockReturnValue(() => undefined),
  }

  let service: RunsWebSocketService

  beforeEach(() => {
    jest.clearAllMocks()
    config.get.mockReturnValue('http://localhost:5173')
    service = new RunsWebSocketService(
      security as unknown as SecurityService,
      authService as unknown as AuthService,
      config as unknown as ConfigService<EnvironmentVariables, true>,
      runEvents as unknown as RunEventsService,
    )
  })

  afterEach(() => {
    service.onModuleDestroy()
  })

  it('rejects unauthenticated upgrade requests with 401', async () => {
    const socket = createMockSocket()
    await service.handleUpgrade(
      {
        url: RUNS_WS_PATH,
        headers: { host: 'localhost:8001' },
      } as IncomingMessage,
      socket,
      Buffer.alloc(0),
    )

    expect(socket.write).toHaveBeenCalledWith(expect.stringContaining('401 Unauthorized'))
    expect(socket.destroy).toHaveBeenCalled()
  })

  it('rejects disallowed cross-origin upgrade requests with 403', async () => {
    const socket = createMockSocket()
    await service.handleUpgrade(
      {
        url: RUNS_WS_PATH,
        headers: {
          host: 'localhost:8001',
          origin: 'https://evil.example',
          cookie: 'access_token=jwt-token',
        },
      } as IncomingMessage,
      socket,
      Buffer.alloc(0),
    )

    expect(socket.write).toHaveBeenCalledWith(expect.stringContaining('403 Forbidden'))
    expect(socket.destroy).toHaveBeenCalled()
  })

  it('rejects invalid workflowId query params with 400 after auth succeeds', async () => {
    security.verifyAccessToken.mockReturnValue({ sub: 'user-1' })
    authService.getUserById.mockResolvedValue({ id: 'user-1', email: 'a@b.com' })
    const socket = createMockSocket()

    await service.handleUpgrade(
      {
        url: `${RUNS_WS_PATH}?workflowId=not-a-uuid`,
        headers: {
          host: 'localhost:8001',
          origin: 'http://localhost:5173',
          cookie: 'access_token=jwt-token',
        },
      } as IncomingMessage,
      socket,
      Buffer.alloc(0),
    )

    expect(socket.write).toHaveBeenCalledWith(expect.stringContaining('400 Bad Request'))
    expect(socket.destroy).toHaveBeenCalled()
  })

  it('broadcasts run and node_run events only to matching owner and workflowId clients', () => {
    const clientMatch = {
      socket: { readyState: WebSocket.OPEN, send: jest.fn(), terminate: jest.fn() },
      ownerId: 'user-1',
      workflowId: 'wf-1',
      isAlive: true,
    }
    const clientAll = {
      socket: { readyState: WebSocket.OPEN, send: jest.fn(), terminate: jest.fn() },
      ownerId: 'user-1',
      workflowId: null,
      isAlive: true,
    }
    const clientOtherWf = {
      socket: { readyState: WebSocket.OPEN, send: jest.fn(), terminate: jest.fn() },
      ownerId: 'user-1',
      workflowId: 'wf-2',
      isAlive: true,
    }
    const clientOtherOwner = {
      socket: { readyState: WebSocket.OPEN, send: jest.fn(), terminate: jest.fn() },
      ownerId: 'user-2',
      workflowId: 'wf-1',
      isAlive: true,
    }

    const clients = (service as unknown as { clients: Set<unknown> }).clients
    clients.add(clientMatch)
    clients.add(clientAll)
    clients.add(clientOtherWf)
    clients.add(clientOtherOwner)

    service.broadcast({
      type: 'run.upserted',
      ownerId: 'user-1',
      workflowId: 'wf-1',
      run: {
        id: 'run-1',
        workflow_id: 'wf-1',
        workflow_version_id: 'ver-1',
        status: 'running',
        trigger_type: 'manual',
        is_test: true,
        trigger_input: {},
        output: null,
        error: null,
        started_at: '2026-11-29T10:00:00.000Z',
        finished_at: null,
        created_at: '2026-11-29T10:00:00.000Z',
      },
    })

    expect(clientMatch.socket.send).toHaveBeenCalledTimes(1)
    const sent = JSON.parse(clientMatch.socket.send.mock.calls[0][0] as string) as Record<
      string,
      unknown
    >
    expect(sent.type).toBe('run.upserted')
    expect(sent.ownerId).toBeUndefined()
    expect(clientAll.socket.send).toHaveBeenCalledTimes(1)
    expect(clientOtherWf.socket.send).not.toHaveBeenCalled()
    expect(clientOtherOwner.socket.send).not.toHaveBeenCalled()
  })
})
