import { HttpStatus, Injectable, Optional } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'

import { HttpDetailException } from '../common/http-detail.exception'
import { validatePublicHttpUrl } from '../common/public-http'
import { EnvironmentVariables } from '../config/env'
import { CredentialsService } from '../credentials/credentials.service'

import { interpolatePrompt, isPlainObject } from './llm-shared'
import {
  NodeExecutionContext,
  NodeExecutionResult,
  NodeExecutor,
  NodeTypeDescriptor,
} from './node.types'

export const NOTIFY_CHANNELS = ['email', 'slack', 'webhook'] as const
export type NotifyChannel = (typeof NOTIFY_CHANNELS)[number]

export interface NotifyNodeConfig {
  channel: NotifyChannel
  to: string
  subject: string
  body: string
}

function tryParseJson(raw: string): unknown | null {
  try {
    return JSON.parse(raw) as unknown
  } catch {
    return null
  }
}

@Injectable()
export class NotifyNodeExecutor implements NodeExecutor<NotifyNodeConfig> {
  readonly descriptor: NodeTypeDescriptor = {
    type: 'notify',
    version: 1,
    label: 'Notify',
    category: 'io',
    icon: 'bell',
    outputs: ['default'],
    config_schema: {
      required: ['channel', 'to'],
      properties: {
        channel: {
          type: 'string',
          enum: [...NOTIFY_CHANNELS],
          default: 'email',
        },
        to: { type: 'string', default: '' },
        subject: { type: 'string', default: '' },
        body: { type: 'string', default: '' },
      },
    },
  }

  constructor(
    @Optional() private readonly credentialsService?: CredentialsService,
    @Optional() private readonly config?: ConfigService<EnvironmentVariables, true>,
  ) {}

  validateConfig(config: unknown): NotifyNodeConfig {
    if (!isPlainObject(config)) {
      throw new HttpDetailException(HttpStatus.BAD_REQUEST, 'Notify config must be an object')
    }

    const rawChannel = typeof config.channel === 'string' ? config.channel.trim().toLowerCase() : 'email'
    if (!(NOTIFY_CHANNELS as readonly string[]).includes(rawChannel)) {
      throw new HttpDetailException(
        HttpStatus.BAD_REQUEST,
        `Notify config "channel" must be one of: ${NOTIFY_CHANNELS.join(', ')}`,
      )
    }

    const to = typeof config.to === 'string' ? config.to.trim() : ''
    if (!to) {
      throw new HttpDetailException(HttpStatus.BAD_REQUEST, 'Notify config "to" is required')
    }

    const subject = typeof config.subject === 'string' ? config.subject : ''
    const body = typeof config.body === 'string' ? config.body : ''

    return {
      channel: rawChannel as NotifyChannel,
      to,
      subject,
      body,
    }
  }

  async execute(config: NotifyNodeConfig, ctx: NodeExecutionContext): Promise<NodeExecutionResult> {
    const validated = this.validateConfig(config)
    const input = isPlainObject(ctx.input) ? ctx.input : {}

    const renderedTo = interpolatePrompt(validated.to, input).trim()
    const renderedSubject = interpolatePrompt(validated.subject, input).trim()
    const renderedBody = interpolatePrompt(validated.body, input).trim()

    if (validated.channel === 'webhook') {
      const targetUrl = validatePublicHttpUrl(renderedTo)
      const parsedJson = renderedBody.trim().startsWith('{') ? tryParseJson(renderedBody) : null
      const payload = parsedJson ?? {
        ...(renderedSubject ? { title: renderedSubject } : {}),
        message: renderedBody,
        text: renderedBody,
      }
      const response = await fetch(targetUrl.toString(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(10_000),
      })
      const responseText = await response.text()
      if (!response.ok) {
        throw new HttpDetailException(
          HttpStatus.BAD_GATEWAY,
          `Webhook notification failed with HTTP ${response.status}`,
        )
      }
      return {
        output: {
          channel: 'webhook',
          delivery_status: 'sent',
          to: targetUrl.toString(),
          subject: renderedSubject,
          status: response.status,
          response: responseText.slice(0, 1000),
        },
        outputHandle: 'default',
        status: 'completed',
      }
    }

    if (validated.channel === 'slack') {
      let webhookUrl: URL | null = null
      if (/^https?:\/\//i.test(renderedTo)) {
        webhookUrl = validatePublicHttpUrl(renderedTo)
      } else if (this.credentialsService) {
        try {
          const cred = await this.credentialsService.getSecretWithProviderForOwner(
            ctx.ownerId,
            renderedTo,
          )
          const rawUrl = cred.secret.webhookUrl ?? cred.secret.apiKey ?? cred.secret.token
          if (typeof rawUrl === 'string' && /^https?:\/\//i.test(rawUrl.trim())) {
            webhookUrl = validatePublicHttpUrl(rawUrl.trim())
          }
        } catch {
          // Treat as channel label for simulated output if no matching webhook credential exists
        }
      }

      if (webhookUrl) {
        const text = renderedSubject ? `*${renderedSubject}*\n${renderedBody}` : renderedBody
        const response = await fetch(webhookUrl.toString(), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text }),
          signal: AbortSignal.timeout(10_000),
        })
        if (!response.ok) {
          throw new HttpDetailException(
            HttpStatus.BAD_GATEWAY,
            `Slack webhook returned HTTP ${response.status}`,
          )
        }
        return {
          output: {
            channel: 'slack',
            delivery_status: 'sent',
            to: renderedTo,
            subject: renderedSubject,
            body: renderedBody,
            status: response.status,
          },
          outputHandle: 'default',
          status: 'completed',
        }
      }

      return {
        output: {
          channel: 'slack',
          delivery_status: 'simulated',
          to: renderedTo,
          subject: renderedSubject,
          body: renderedBody,
          note: 'Simulated Slack notification (enter a Slack Incoming Webhook URL or credential name for live delivery).',
        },
        outputHandle: 'default',
        status: 'completed',
      }
    }

    // email channel: live send via Resend API when configured, otherwise clean simulated output
    const resendApiKey = this.config?.get('RESEND_API_KEY', { infer: true })?.trim()
    const resendFrom = this.config?.get('RESEND_FROM_EMAIL', { infer: true })?.trim()
    if (resendApiKey && resendFrom) {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: resendFrom,
          to: [renderedTo],
          subject: renderedSubject || 'Workflow notification',
          text: renderedBody,
        }),
        signal: AbortSignal.timeout(10_000),
      })
      if (!response.ok) {
        throw new HttpDetailException(
          HttpStatus.BAD_GATEWAY,
          `Email delivery failed with HTTP ${response.status}`,
        )
      }
      return {
        output: {
          channel: 'email',
          delivery_status: 'sent',
          to: renderedTo,
          subject: renderedSubject,
          body: renderedBody,
          status: response.status,
        },
        outputHandle: 'default',
        status: 'completed',
      }
    }

    return {
      output: {
        channel: 'email',
        delivery_status: 'simulated',
        to: renderedTo,
        subject: renderedSubject,
        body: renderedBody,
        note: 'Simulated email notification (set RESEND_API_KEY and RESEND_FROM_EMAIL for live send).',
      },
      outputHandle: 'default',
      status: 'completed',
    }
  }
}
