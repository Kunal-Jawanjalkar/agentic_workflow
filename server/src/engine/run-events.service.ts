import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import Redis, { type RedisOptions } from 'ioredis'
import { EventEmitter } from 'node:events'

import { EnvironmentVariables } from '../config/env'

import { RunStreamEvent } from './run-events.types'

export const RUN_EVENTS_CHANNEL = 'workflow:run-events'

@Injectable()
export class RunEventsService implements OnModuleDestroy {
  private readonly logger = new Logger(RunEventsService.name)
  private readonly localEmitter = new EventEmitter()
  private publisher: Redis | null = null
  private subscriber: Redis | null = null
  private subscribingPromise: Promise<void> | null = null

  constructor(private readonly config: ConfigService<EnvironmentVariables, true>) {}

  private isTestEnv(): boolean {
    return (
      this.config.get('NODE_ENV', { infer: true }) === 'test' ||
      process.env.JEST_WORKER_ID !== undefined
    )
  }

  private redisOptions(): RedisOptions {
    const password = this.config.get('REDIS_PASSWORD', { infer: true })
    return {
      host: this.config.get('REDIS_HOST', { infer: true }),
      port: this.config.get('REDIS_PORT', { infer: true }),
      ...(password ? { password } : {}),
      lazyConnect: true,
      maxRetriesPerRequest: 1,
    }
  }

  private async ensurePublisher(): Promise<Redis | null> {
    if (this.isTestEnv()) {
      return null
    }
    if (!this.publisher) {
      this.publisher = new Redis(this.redisOptions())
      this.publisher.on('error', (err) => {
        this.logger.warn(`RunEvents Redis publisher error: ${err.message}`)
      })
    }
    if (this.publisher.status === 'wait') {
      await this.publisher.connect()
    }
    return this.publisher
  }

  private async ensureSubscribed(): Promise<void> {
    if (this.isTestEnv() || this.subscriber) {
      return
    }
    if (!this.subscribingPromise) {
      this.subscribingPromise = (async () => {
        const sub = new Redis(this.redisOptions())
        sub.on('error', (err) => {
          this.logger.warn(`RunEvents Redis subscriber error: ${err.message}`)
        })
        sub.on('message', (channel, raw) => {
          if (channel !== RUN_EVENTS_CHANNEL) {
            return
          }
          try {
            const event = JSON.parse(raw) as RunStreamEvent
            this.localEmitter.emit('event', event)
          } catch {
            // Ignore malformed messages
          }
        })
        await sub.connect()
        await sub.subscribe(RUN_EVENTS_CHANNEL)
        this.subscriber = sub
      })().catch((err) => {
        this.subscribingPromise = null
        this.logger.warn(
          `Could not subscribe to Redis run events: ${err instanceof Error ? err.message : String(err)}`,
        )
      })
    }
    await this.subscribingPromise
  }

  async publish(event: RunStreamEvent): Promise<void> {
    if (this.isTestEnv()) {
      this.localEmitter.emit('event', event)
      return
    }
    try {
      const pub = await this.ensurePublisher()
      if (pub) {
        await pub.publish(RUN_EVENTS_CHANNEL, JSON.stringify(event))
        // If this process isn't subscribed via Redis, also notify local listeners once.
        if (!this.subscriber) {
          this.localEmitter.emit('event', event)
        }
        return
      }
    } catch (error) {
      this.logger.warn(
        `Falling back to in-process run event delivery: ${error instanceof Error ? error.message : String(error)}`,
      )
    }
    this.localEmitter.emit('event', event)
  }

  subscribe(listener: (event: RunStreamEvent) => void): () => void {
    this.localEmitter.on('event', listener)
    void this.ensureSubscribed()
    return () => {
      this.localEmitter.off('event', listener)
    }
  }

  async onModuleDestroy(): Promise<void> {
    const clients = [this.publisher, this.subscriber].filter(
      (client): client is Redis => client !== null,
    )
    this.publisher = null
    this.subscriber = null
    await Promise.all(
      clients.map(async (client) => {
        try {
          await client.quit()
        } catch {
          client.disconnect()
        }
      }),
    )
  }
}
