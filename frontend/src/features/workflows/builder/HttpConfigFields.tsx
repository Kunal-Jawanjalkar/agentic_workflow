import type { Edge, Node } from '@xyflow/react'
import { Plus, Trash2 } from 'lucide-react'
import { useId } from 'react'
import { Link } from 'react-router-dom'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { providerLabel } from '@/features/credentials/api'
import { useCredentials } from '@/features/credentials/hooks'
import { PromptVariableField } from '@/features/workflows/builder/AiModelCredentialFields'
import { buildUpstreamPromptVariables } from '@/features/workflows/builder/llm-config'
import type { BuilderNodeData, HttpNodeConfig } from '@/features/workflows/builder/types'

const HTTP_METHODS: HttpNodeConfig['method'][] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']

const selectClassName =
  'h-8 w-full rounded-lg border border-input bg-background px-2.5 text-sm text-foreground dark:bg-input/30'

type HttpConfigFieldsProps = {
  nodeId: string
  config: HttpNodeConfig
  nodes: Node<BuilderNodeData>[]
  edges: Edge[]
  onPatch: (patch: Record<string, unknown>) => void
}

export function HttpConfigFields({
  nodeId,
  config,
  nodes,
  edges,
  onPatch,
}: HttpConfigFieldsProps) {
  const methodId = useId()
  const urlId = useId()
  const credId = useId()

  const { data: credentials = [] } = useCredentials()
  const upstreamVars = buildUpstreamPromptVariables(nodeId, nodes, edges)

  const method = config.method ?? 'GET'
  const url = config.url ?? ''
  const headersObj = config.headers ?? {}
  const headerEntries = Object.entries(headersObj)

  const updateHeaders = (nextEntries: [string, string][]) => {
    const next: Record<string, string> = {}
    for (const [key, value] of nextEntries) {
      next[key] = value
    }
    onPatch({ headers: next })
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-[110px_1fr]">
        <div className="space-y-1.5">
          <label htmlFor={methodId} className="text-xs font-medium text-muted-foreground">
            Method
          </label>
          <select
            id={methodId}
            className={selectClassName}
            value={method}
            onChange={(event) => onPatch({ method: event.target.value })}
          >
            {HTTP_METHODS.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <label htmlFor={urlId} className="text-xs font-medium text-muted-foreground">
            Request URL
          </label>
          <Input
            id={urlId}
            value={url}
            placeholder="https://api.example.com/v1/items?q={{ trigger.query }}"
            onChange={(event) => onPatch({ url: event.target.value })}
          />
        </div>
      </div>

      {upstreamVars.length > 0 ? (
        <div className="flex flex-wrap gap-1">
          {upstreamVars.slice(0, 6).map((variable) => (
            <Button
              key={variable.token}
              type="button"
              variant="outline"
              size="xs"
              onClick={() => onPatch({ url: `${url}${variable.token}` })}
              className="h-6 px-1.5 font-mono text-[10px]"
            >
              +{variable.token}
            </Button>
          ))}
        </div>
      ) : null}

      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor={credId} className="text-xs font-medium text-muted-foreground">
            Bearer Credential (optional)
          </label>
          <Link to="/credentials" className="text-xs text-primary hover:underline">
            Manage
          </Link>
        </div>
        <select
          id={credId}
          className={selectClassName}
          value={config.credential_label ?? ''}
          onChange={(event) => onPatch({ credential_label: event.target.value })}
        >
          <option value="">None</option>
          {credentials.map((cred) => (
            <option key={cred.id} value={cred.name}>
              {cred.name} ({providerLabel(cred.provider)})
            </option>
          ))}
        </select>
      </div>

      <div className="space-y-2 border-t border-border/60 pt-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-muted-foreground">Request Headers</span>
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={() => updateHeaders([...headerEntries, ['', '']])}
            className="gap-1"
          >
            <Plus className="size-3" />
            Add header
          </Button>
        </div>

        {headerEntries.length === 0 ? (
          <p className="text-[11px] text-muted-foreground">No custom headers configured.</p>
        ) : (
          <div className="space-y-2">
            {headerEntries.map(([headerKey, headerVal], index) => (
              <div key={index} className="grid grid-cols-[1fr_1fr_auto] items-center gap-1.5">
                <Input
                  aria-label={`Header name ${index + 1}`}
                  placeholder="Header"
                  value={headerKey}
                  onChange={(event) =>
                    updateHeaders(
                      headerEntries.map((entry, idx) =>
                        idx === index ? [event.target.value, entry[1]] : entry,
                      ),
                    )
                  }
                />
                <Input
                  aria-label={`Header value ${index + 1}`}
                  placeholder="Value or {{ var }}"
                  value={headerVal}
                  onChange={(event) =>
                    updateHeaders(
                      headerEntries.map((entry, idx) =>
                        idx === index ? [entry[0], event.target.value] : entry,
                      ),
                    )
                  }
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label={`Remove header ${index + 1}`}
                  onClick={() =>
                    updateHeaders(headerEntries.filter((_, idx) => idx !== index))
                  }
                >
                  <Trash2 className="size-3.5" />
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>

      {method !== 'GET' ? (
        <div className="border-t border-border/60 pt-3">
          <PromptVariableField
            nodeId={nodeId}
            fieldKey="body"
            label="Request Body (JSON or text)"
            value={config.body ?? ''}
            placeholder='{"query":"{{ trigger.query }}"}'
            nodes={nodes}
            edges={edges}
            onPatch={onPatch}
          />
        </div>
      ) : null}
    </div>
  )
}
