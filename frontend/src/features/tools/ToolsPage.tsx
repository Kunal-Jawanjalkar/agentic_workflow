import { Plus, Trash2, Wrench } from 'lucide-react'
import { useId, useState, type FormEvent } from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { providerLabel } from '@/features/credentials/api'
import { useCredentials } from '@/features/credentials/hooks'
import type { CustomToolHttpMethod } from '@/features/tools/api'
import {
  useCreateCustomTool,
  useCustomTools,
  useDeleteCustomTool,
} from '@/features/tools/hooks'
import { getMutationErrorMessage } from '@/lib/mutation-error'

type ParamRow = {
  name: string
  type: 'string' | 'number' | 'boolean'
  description: string
  required: boolean
}

const HTTP_METHODS: CustomToolHttpMethod[] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']

function buildJsonSchemaFromRows(rows: ParamRow[]): Record<string, unknown> {
  const properties: Record<string, Record<string, string>> = {}
  const required: string[] = []

  for (const row of rows) {
    const key = row.name.trim()
    if (!key) {
      continue
    }
    properties[key] = {
      type: row.type,
      ...(row.description.trim() ? { description: row.description.trim() } : {}),
    }
    if (row.required) {
      required.push(key)
    }
  }

  return {
    type: 'object',
    properties,
    ...(required.length > 0 ? { required } : {}),
    additionalProperties: false,
  }
}

export function ToolsPage() {
  const nameId = useId()
  const descId = useId()
  const methodId = useId()
  const urlId = useId()
  const credId = useId()
  const bodyId = useId()

  const { data: tools = [], isPending, isError } = useCustomTools()
  const { data: credentials = [] } = useCredentials()
  const createMutation = useCreateCustomTool()
  const deleteMutation = useDeleteCustomTool()

  const [showForm, setShowForm] = useState(false)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [method, setMethod] = useState<CustomToolHttpMethod>('GET')
  const [url, setUrl] = useState('')
  const [credentialLabel, setCredentialLabel] = useState('')
  const [bodyTemplate, setBodyTemplate] = useState('')
  const [params, setParams] = useState<ParamRow[]>([
    { name: 'query', type: 'string', description: 'Lookup value', required: true },
  ])
  const [validationError, setValidationError] = useState<string | null>(null)

  const serverError = getMutationErrorMessage(createMutation.error)

  const resetForm = () => {
    setName('')
    setDescription('')
    setMethod('GET')
    setUrl('')
    setCredentialLabel('')
    setBodyTemplate('')
    setParams([{ name: 'query', type: 'string', description: 'Lookup value', required: true }])
    setValidationError(null)
    createMutation.reset()
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!name.trim() || !description.trim() || !url.trim()) {
      setValidationError('Name, description, and URL are required.')
      return
    }
    setValidationError(null)
    try {
      await createMutation.mutateAsync({
        name: name.trim(),
        description: description.trim(),
        input_schema: buildJsonSchemaFromRows(params),
        config: {
          url: url.trim(),
          method,
          ...(credentialLabel ? { credential_label: credentialLabel } : {}),
          ...(method !== 'GET' && bodyTemplate.trim()
            ? { body_template: bodyTemplate.trim() }
            : {}),
        },
      })
      resetForm()
      setShowForm(false)
    } catch {
      // Displayed via serverError
    }
  }

  return (
    <div className="flex min-h-full flex-col gap-6 p-6 md:p-8">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Custom Tools</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Define reusable HTTP API tools that Agent nodes can invoke during reasoning.
          </p>
        </div>
        {!showForm ? (
          <Button
            type="button"
            variant="outline"
            className="gap-1.5"
            onClick={() => {
              resetForm()
              setShowForm(true)
            }}
          >
            <Plus className="size-4" />
            New tool
          </Button>
        ) : null}
      </header>

      {showForm ? (
        <section className="rounded-xl border border-border/60 bg-card p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-medium">Create custom HTTP tool</h2>
            <Button type="button" variant="ghost" size="sm" onClick={() => setShowForm(false)}>
              Cancel
            </Button>
          </div>
          <form onSubmit={(event) => void handleSubmit(event)} className="space-y-4">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor={nameId} className="text-sm font-medium">
                  Tool name
                </label>
                <Input
                  id={nameId}
                  value={name}
                  placeholder="e.g. lookup_order"
                  onChange={(event) => setName(event.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  Letters, numbers, underscores, or hyphens (exposed to the LLM).
                </p>
              </div>
              <div className="space-y-1.5">
                <label htmlFor={credId} className="text-sm font-medium">
                  Bearer credential (optional)
                </label>
                <select
                  id={credId}
                  value={credentialLabel}
                  onChange={(event) => setCredentialLabel(event.target.value)}
                  className="h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm dark:bg-input/30"
                >
                  <option value="">None</option>
                  {credentials.map((cred) => (
                    <option key={cred.id} value={cred.name}>
                      {cred.name} ({providerLabel(cred.provider)})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor={descId} className="text-sm font-medium">
                Description (shown to the Agent)
              </label>
              <Input
                id={descId}
                value={description}
                placeholder="Look up customer order status by order ID"
                onChange={(event) => setDescription(event.target.value)}
              />
            </div>

            <div className="grid gap-4 md:grid-cols-[140px_1fr]">
              <div className="space-y-1.5">
                <label htmlFor={methodId} className="text-sm font-medium">
                  Method
                </label>
                <select
                  id={methodId}
                  value={method}
                  onChange={(event) => setMethod(event.target.value as CustomToolHttpMethod)}
                  className="h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm dark:bg-input/30"
                >
                  {HTTP_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label htmlFor={urlId} className="text-sm font-medium">
                  URL template
                </label>
                <Input
                  id={urlId}
                  value={url}
                  placeholder="https://api.example.com/search?q={{query}}"
                  onChange={(event) => setUrl(event.target.value)}
                />
              </div>
            </div>

            {method !== 'GET' ? (
              <div className="space-y-1.5">
                <label htmlFor={bodyId} className="text-sm font-medium">
                  JSON Body template (optional)
                </label>
                <textarea
                  id={bodyId}
                  value={bodyTemplate}
                  onChange={(event) => setBodyTemplate(event.target.value)}
                  placeholder='{"query":"{{query}}"}'
                  className="min-h-20 w-full rounded-lg border border-input bg-transparent px-2.5 py-2 font-mono text-xs dark:bg-input/30"
                />
              </div>
            ) : null}

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">Parameters</span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setParams((curr) => [
                      ...curr,
                      { name: '', type: 'string', description: '', required: false },
                    ])
                  }
                >
                  Add parameter
                </Button>
              </div>
              <div className="space-y-2">
                {params.map((row, index) => (
                  <div key={index} className="grid gap-2 sm:grid-cols-[1fr_110px_1.4fr_auto_auto]">
                    <Input
                      placeholder="Param name"
                      value={row.name}
                      onChange={(event) =>
                        setParams((curr) =>
                          curr.map((item, i) =>
                            i === index ? { ...item, name: event.target.value } : item,
                          ),
                        )
                      }
                    />
                    <select
                      value={row.type}
                      onChange={(event) =>
                        setParams((curr) =>
                          curr.map((item, i) =>
                            i === index
                              ? { ...item, type: event.target.value as ParamRow['type'] }
                              : item,
                          ),
                        )
                      }
                      className="h-9 rounded-lg border border-input bg-transparent px-2 text-sm dark:bg-input/30"
                    >
                      <option value="string">string</option>
                      <option value="number">number</option>
                      <option value="boolean">boolean</option>
                    </select>
                    <Input
                      placeholder="Description for LLM"
                      value={row.description}
                      onChange={(event) =>
                        setParams((curr) =>
                          curr.map((item, i) =>
                            i === index ? { ...item, description: event.target.value } : item,
                          ),
                        )
                      }
                    />
                    <label className="flex items-center gap-1.5 text-xs">
                      <input
                        type="checkbox"
                        checked={row.required}
                        onChange={(event) =>
                          setParams((curr) =>
                            curr.map((item, i) =>
                              i === index ? { ...item, required: event.target.checked } : item,
                            ),
                          )
                        }
                      />
                      Req
                    </label>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Remove parameter"
                      onClick={() => setParams((curr) => curr.filter((_, i) => i !== index))}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                ))}
              </div>
            </div>

            {validationError || serverError ? (
              <p role="alert" className="text-sm text-destructive">
                {validationError ?? serverError}
              </p>
            ) : null}

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setShowForm(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending ? 'Saving…' : 'Save tool'}
              </Button>
            </div>
          </form>
        </section>
      ) : null}

      <div className="overflow-hidden rounded-xl border border-border/60 bg-card">
        <table className="w-full min-w-[600px] text-left text-sm">
          <thead>
            <tr className="border-b border-border/60 text-muted-foreground">
              <th className="px-5 py-3 font-medium">Name</th>
              <th className="px-5 py-3 font-medium">Method & URL</th>
              <th className="px-5 py-3 font-medium">Description</th>
              <th className="px-5 py-3 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody>
            {isPending ? (
              <tr>
                <td colSpan={4} className="px-5 py-10 text-center text-muted-foreground">
                  Loading tools…
                </td>
              </tr>
            ) : isError ? (
              <tr>
                <td colSpan={4} className="px-5 py-10 text-center text-destructive">
                  Could not load custom tools.
                </td>
              </tr>
            ) : tools.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-5 py-12 text-center">
                  <div className="mx-auto flex max-w-sm flex-col items-center gap-2">
                    <Wrench className="size-5 text-muted-foreground" aria-hidden />
                    <p className="font-medium">No custom tools yet</p>
                    <p className="text-xs text-muted-foreground">
                      Create an HTTP tool to let Agent nodes call your own APIs.
                    </p>
                  </div>
                </td>
              </tr>
            ) : (
              tools.map((tool) => (
                <tr key={tool.id} className="border-b border-border/40 last:border-0">
                  <td className="px-5 py-4 font-mono text-xs font-medium">{tool.name}</td>
                  <td className="px-5 py-4 font-mono text-xs text-muted-foreground">
                    {tool.config.method} {tool.config.url}
                  </td>
                  <td className="px-5 py-4 text-muted-foreground">{tool.description}</td>
                  <td className="px-5 py-4 text-right">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Delete ${tool.name}`}
                      onClick={() => void deleteMutation.mutateAsync(tool.id)}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
