import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  Optional,
} from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { HttpAdapterHost } from '@nestjs/core'
import { IncomingMessage } from 'node:http'
import { Duplex } from 'node:stream'
import { WebSocket, WebSocketServer } from 'ws'

import { AuthService } from '../auth/auth.service'
import { ACCESS_TOKEN_COOKIE_NAME } from '../auth/cookies'
import { SecurityService } from '../auth/security.service'
import { EnvironmentVariables, corsOriginList } from '../config/env'
import { RunEventsService } from '../engine/run-events.service'
import { RunStreamEvent } from '../engine/run-events.types'

export const RUNS_WS_PATH = '/api/v1/ws/runs'
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

interface ConnectedClient {
  socket: WebSocket
  ownerId: string
  workflowId: string | null
  isAlive: boolean
}

function parseCookieHeader(header: string | undefined): Record<string, string> {
  if (!header) {
    return {}
  }
  const cookies: Record<string, string> = {}
  for (const part of header.split(';')) {
    const eqIndex = part.indexOf('=')
    if (eqIndex <= 0) {
      continue
    }
    const name = part.slice(0, eqIndex).trim()
    const rawValue = part.slice(eqIndex + 1).trim()
    try {
      cookies[name] = decodeURIComponent(rawValue)
    } catch {
      cookies[name] = rawValue
    }
  }
  return cookies
}

function rejectUpgrade(socket: Duplex, statusCode: number, reason: string): void {
  socket.write(`HTTP/1.1 ${statusCode} ${reason}\r\nConnection: close\r\n\r\n`)
  socket.destroy()
}

type UpgradeListener = (req: IncomingMessage, socket: Duplex, head: Buffer) => void

@Injectable()
export class RunsWebSocketService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RunsWebSocketService.name)
  private readonly clients = new Set<ConnectedClient>()
  private wss: WebSocketServer | null = null
  private unsubscribeEvents: (() => void) | null = null
  private heartbeatTimer: NodeJS.Timeout | null = null
  private attachedServer: {
    off?: (event: 'upgrade', listener: UpgradeListener) => void
    on: (event: 'upgrade', listener: UpgradeListener) => void
  } | null = null

  private readonly onUpgradeListener: UpgradeListener = (req, socket, head) => {
    void this.handleUpgrade(req, socket, head)
  }

  constructor(
    private readonly security: SecurityService,
    private readonly authService: AuthService,
    private readonly config: ConfigService<EnvironmentVariables, true>,
    private readonly runEvents: RunEventsService,
    @Optional() private readonly httpAdapterHost?: HttpAdapterHost,
  ) {}

  onModuleInit(): void {
    const isTest =
      this.config.get('NODE_ENV', { infer: true }) === 'test' ||
      process.env.JEST_WORKER_ID !== undefined
    if (isTest) {
      return
    }
    const httpServer = this.httpAdapterHost?.httpAdapter?.getHttpServer?.() as
      | {
          on: (event: 'upgrade', listener: (req: IncomingMessage, socket: Duplex, head: Buffer) => void) => void
          off?: (event: 'upgrade', listener: (req: IncomingMessage, socket: Duplex, head: Buffer) => void) => void
        }
      | undefined

    if (!httpServer || typeof httpServer.on !== 'function') {
      return
    }

    this.ensureWss()
    httpServer.on('upgrade', this.onUpgradeListener)
    this.attachedServer = httpServer
    this.unsubscribeEvents = this.runEvents.subscribe((event) => this.broadcast(event))

    this.heartbeatTimer = setInterval(() => {
      for (const client of this.clients) {
        if (!client.isAlive) {
          client.socket.terminate()
          this.clients.delete(client)
          continue
        }
        client.isAlive = false
        if (client.socket.readyState === WebSocket.OPEN) {
          client.socket.ping()
        }
      }
    }, 30_000)
    this.heartbeatTimer.unref?.()
    this.logger.log(`Runs WebSocket server attached at ${RUNS_WS_PATH}`)
  }

  private ensureWss(): WebSocketServer {
    if (!this.wss) {
      this.wss = new WebSocketServer({ noServer: true })
    }
    return this.wss
  }

  async handleUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer): Promise<void> {
    let parsedUrl: URL
    try {
      parsedUrl = new URL(req.url ?? '', `http://${req.headers.host ?? 'localhost'}`)
    } catch {
      rejectUpgrade(socket, 400, 'Bad Request')
      return
    }

    if (parsedUrl.pathname !== RUNS_WS_PATH) {
      return
    }

    const origin = req.headers.origin
    if (origin) {
      const allowedOrigins = corsOriginList(this.config.get('CORS_ORIGINS', { infer: true }))
      const sameOrigin = `http://${req.headers.host ?? ''}` === origin || `https://${req.headers.host ?? ''}` === origin
      if (!sameOrigin && !allowedOrigins.includes(origin)) {
        rejectUpgrade(socket, 403, 'Forbidden')
        return
      }
    }

    const cookies = parseCookieHeader(req.headers.cookie)
    const token = cookies[ACCESS_TOKEN_COOKIE_NAME]
    if (!token) {
      rejectUpgrade(socket, 401, 'Unauthorized')
      return
    }

    let ownerId: string
    try {
      const payload = this.security.verifyAccessToken(token)
      const user = await this.authService.getUserById(payload.sub)
      if (!user) {
        rejectUpgrade(socket, 401, 'Unauthorized')
        return
      }
      ownerId = user.id
    } catch {
      rejectUpgrade(socket, 401, 'Unauthorized')
      return
    }

    const workflowIdParam = parsedUrl.searchParams.get('workflowId')
    if (workflowIdParam && !UUID_REGEX.test(workflowIdParam)) {
      rejectUpgrade(socket, 400, 'Bad Request')
      return
    }

    const wss = this.ensureWss()
    wss.handleUpgrade(req, socket, head, (ws) => {
      const entry: ConnectedClient = {
        socket: ws,
        ownerId,
        workflowId: workflowIdParam ?? null,
        isAlive: true,
      }
      this.clients.add(entry)

      ws.on('pong', () => {
        entry.isAlive = true
      })

      ws.on('message', (raw) => {
        try {
          const msg = JSON.parse(raw.toString()) as { type?: unknown; workflowId?: unknown }
          if (msg.type === 'subscribe') {
            if (msg.workflowId === null || msg.workflowId === undefined || msg.workflowId === '') {
              entry.workflowId = null
            } else if (typeof msg.workflowId === 'string' && UUID_REGEX.test(msg.workflowId)) {
              entry.workflowId = msg.workflowId
            }
          }
        } catch {
          // Ignore invalid client messages
        }
      })

      ws.on('close', () => {
        this.clients.delete(entry)
      })

      ws.on('error', () => {
        this.clients.delete(entry)
      })

      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'connected', workflowId: entry.workflowId }))
      }
    })
  }

  broadcast(event: RunStreamEvent): void {
    let serialized: string | null = null
    for (const client of this.clients) {
      if (client.ownerId !== event.ownerId) {
        continue
      }
      if (client.workflowId && client.workflowId !== event.workflowId) {
        continue
      }
      if (client.socket.readyState !== WebSocket.OPEN) {
        continue
      }
      if (serialized === null) {
        const publicPayload =
          event.type === 'run.upserted'
            ? { type: event.type, workflowId: event.workflowId, run: event.run }
            : {
                type: event.type,
                workflowId: event.workflowId,
                runId: event.runId,
                nodeRun: event.nodeRun,
              }
        serialized = JSON.stringify(publicPayload)
      }
      client.socket.send(serialized)
    }
  }

  onModuleDestroy(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer)
      this.heartbeatTimer = null
    }
    this.unsubscribeEvents?.()
    this.unsubscribeEvents = null
    this.attachedServer?.off?.('upgrade', this.onUpgradeListener)
    this.attachedServer = null
    for (const client of this.clients) {
      client.socket.terminate()
    }
    this.clients.clear()
    this.wss?.close()
    this.wss = null
  }
}
