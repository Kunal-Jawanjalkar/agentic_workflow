import type { Edge, Node } from '@xyflow/react'
import { useId } from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { PromptVariableField } from '@/features/workflows/builder/AiModelCredentialFields'
import { buildUpstreamPromptVariables } from '@/features/workflows/builder/llm-config'
import type { BuilderNodeData, NotifyNodeConfig } from '@/features/workflows/builder/types'

const CHANNELS: { value: NotifyNodeConfig['channel']; label: string }[] = [
  { value: 'email', label: 'Email' },
  { value: 'slack', label: 'Slack' },
  { value: 'webhook', label: 'Webhook' },
]

const selectClassName =
  'h-8 w-full rounded-lg border border-input bg-background px-2.5 text-sm text-foreground dark:bg-input/30'

type NotifyConfigFieldsProps = {
  nodeId: string
  config: NotifyNodeConfig
  nodes: Node<BuilderNodeData>[]
  edges: Edge[]
  onPatch: (patch: Record<string, unknown>) => void
}

export function NotifyConfigFields({
  nodeId,
  config,
  nodes,
  edges,
  onPatch,
}: NotifyConfigFieldsProps) {
  const channelId = useId()
  const toId = useId()
  const subjectId = useId()

  const upstreamVars = buildUpstreamPromptVariables(nodeId, nodes, edges)
  const channel = config.channel ?? 'email'
  const toValue = config.to ?? ''

  const toLabel =
    channel === 'webhook'
      ? 'Webhook URL'
      : channel === 'slack'
        ? 'Slack Webhook URL or Channel'
        : 'Recipient Email'
  const toPlaceholder =
    channel === 'webhook'
      ? 'https://api.example.com/notify'
      : channel === 'slack'
        ? 'https://hooks.slack.com/services/... or #alerts'
        : 'ops@company.com'

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <label htmlFor={channelId} className="text-xs font-medium text-muted-foreground">
          Channel
        </label>
        <select
          id={channelId}
          className={selectClassName}
          value={channel}
          onChange={(event) => onPatch({ channel: event.target.value })}
        >
          {CHANNELS.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </select>
      </div>

      <div className="space-y-1.5">
        <label htmlFor={toId} className="text-xs font-medium text-muted-foreground">
          {toLabel}
        </label>
        <Input
          id={toId}
          value={toValue}
          placeholder={toPlaceholder}
          onChange={(event) => onPatch({ to: event.target.value })}
        />
        {upstreamVars.length > 0 ? (
          <div className="flex flex-wrap gap-1 pt-0.5">
            {upstreamVars.slice(0, 5).map((variable) => (
              <Button
                key={variable.token}
                type="button"
                variant="outline"
                size="xs"
                onClick={() => onPatch({ to: `${toValue}${variable.token}` })}
                className="h-6 px-1.5 font-mono text-[10px]"
              >
                +{variable.token}
              </Button>
            ))}
          </div>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <label htmlFor={subjectId} className="text-xs font-medium text-muted-foreground">
          {channel === 'webhook' ? 'Event Title (optional)' : 'Subject'}
        </label>
        <Input
          id={subjectId}
          value={config.subject ?? ''}
          placeholder={
            channel === 'webhook' ? 'Optional payload title' : 'Workflow alert: {{ trigger.topic }}'
          }
          onChange={(event) => onPatch({ subject: event.target.value })}
        />
      </div>

      <PromptVariableField
        nodeId={nodeId}
        fieldKey="body"
        label="Message"
        value={config.body ?? ''}
        placeholder="Notification message or JSON payload, e.g. Summary: {{ text }}"
        nodes={nodes}
        edges={edges}
        onPatch={onPatch}
      />

      {channel !== 'webhook' ? (
        <p className="text-[11px] text-muted-foreground">
          {channel === 'slack'
            ? 'Provide a Slack Incoming Webhook URL (or credential name) for live delivery, or a #channel label for simulated delivery.'
            : 'Uses RESEND_API_KEY + RESEND_FROM_EMAIL when configured on the server; otherwise records simulated delivery output.'}
        </p>
      ) : null}
    </div>
  )
}
