import { useId } from 'react'
import { Link } from 'react-router-dom'
import type { Edge, Node } from '@xyflow/react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useKnowledgeBases } from '@/features/knowledge/hooks'
import { useCustomTools } from '@/features/tools/hooks'
import {
  CredentialModelFields,
  PromptVariableField,
} from '@/features/workflows/builder/AiModelCredentialFields'
import { listAgentToolOptions } from '@/features/workflows/builder/llm-config'
import type { AgentNodeConfig, BuilderNodeData } from '@/features/workflows/builder/types'

type AgentConfigFieldsProps = {
  nodeId: string
  configSchema: Record<string, unknown>
  config: AgentNodeConfig
  nodes: Node<BuilderNodeData>[]
  edges: Edge[]
  onPatch: (patch: Record<string, unknown>) => void
}

const textareaClassName =
  'min-h-24 w-full rounded-lg border border-input bg-transparent px-2.5 py-2 text-sm dark:bg-input/30'

function toggleId(list: string[], id: string): string[] {
  return list.includes(id) ? list.filter((item) => item !== id) : [...list, id]
}

export function AgentConfigFields({
  nodeId,
  configSchema,
  config,
  nodes,
  edges,
  onPatch,
}: AgentConfigFieldsProps) {
  const systemPromptId = useId()
  const maxIterationsId = useId()
  const ragTopKId = useId()
  const memorySessionId = useId()
  const memoryWindowId = useId()

  const { data: customTools = [] } = useCustomTools()
  const { data: knowledgeBases = [] } = useKnowledgeBases()

  const selectedTools = Array.isArray(config.tools) ? config.tools : []
  const selectedCustomTools = Array.isArray(config.custom_tool_ids) ? config.custom_tool_ids : []
  const selectedKbs = Array.isArray(config.knowledge_base_ids) ? config.knowledge_base_ids : []

  const toolOptions = listAgentToolOptions(configSchema)
  const maxIterations = typeof config.max_iterations === 'number' ? config.max_iterations : 5
  const ragTopK = typeof config.rag_top_k === 'number' ? config.rag_top_k : 4
  const memoryEnabled = config.memory_enabled === true
  const memoryWindow = typeof config.memory_window === 'number' ? config.memory_window : 10
  const structuredOutput = config.structured_output === true

  return (
    <div className="space-y-4">
      <CredentialModelFields
        key={nodeId}
        credentialLabel={config.credential_label ?? ''}
        model={config.model ?? ''}
        onPatch={onPatch}
      />

      <div className="space-y-1.5">
        <label htmlFor={systemPromptId} className="text-xs font-medium text-muted-foreground">
          System Prompt
        </label>
        <textarea
          id={systemPromptId}
          className={textareaClassName}
          placeholder="Define the agent role, rules, and how to use tools…"
          value={config.system_prompt ?? ''}
          onChange={(event) => onPatch({ system_prompt: event.target.value })}
        />
      </div>

      <PromptVariableField
        nodeId={nodeId}
        fieldKey="prompt"
        label="Task Prompt"
        value={config.prompt ?? ''}
        placeholder="Goal or user input, e.g. Research {{ trigger.topic }}"
        nodes={nodes}
        edges={edges}
        onPatch={onPatch}
      />

      <div className="space-y-2">
        <span className="text-xs font-medium text-muted-foreground">Built-in Tools</span>
        <div className="space-y-1.5">
          {toolOptions.map((tool) => (
            <label
              key={tool.id}
              className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-border/60 bg-muted/15 px-2.5 py-2 text-xs hover:bg-muted/30"
            >
              <input
                type="checkbox"
                checked={selectedTools.includes(tool.id)}
                onChange={() => onPatch({ tools: toggleId(selectedTools, tool.id) })}
                className="mt-0.5 size-3.5 accent-primary"
              />
              <span className="min-w-0">
                <span className="block font-medium text-foreground">{tool.label}</span>
                <span className="block text-[11px] text-muted-foreground">{tool.description}</span>
              </span>
            </label>
          ))}
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-muted-foreground">Custom Tools</span>
          <Link to="/tools" className="text-xs text-primary hover:underline">
            Manage
          </Link>
        </div>
        {customTools.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            No custom tools yet.{' '}
            <Link to="/tools" className="underline">
              Create one
            </Link>
            .
          </p>
        ) : (
          <div className="space-y-1.5">
            {customTools.map((tool) => (
              <label
                key={tool.id}
                className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-border/60 bg-muted/15 px-2.5 py-2 text-xs hover:bg-muted/30"
              >
                <input
                  type="checkbox"
                  checked={selectedCustomTools.includes(tool.id)}
                  onChange={() =>
                    onPatch({ custom_tool_ids: toggleId(selectedCustomTools, tool.id) })
                  }
                  className="mt-0.5 size-3.5 accent-primary"
                />
                <span className="min-w-0">
                  <span className="block font-mono font-medium text-foreground">{tool.name}</span>
                  <span className="block text-[11px] text-muted-foreground">
                    {tool.description}
                  </span>
                </span>
              </label>
            ))}
          </div>
        )}
      </div>

      <div className="space-y-2 border-t border-border/60 pt-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-muted-foreground">
            Knowledge Bases (RAG)
          </span>
          <Link to="/knowledge" className="text-xs text-primary hover:underline">
            Manage
          </Link>
        </div>
        {knowledgeBases.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            No knowledge bases yet.{' '}
            <Link to="/knowledge" className="underline">
              Add data source
            </Link>
            .
          </p>
        ) : (
          <div className="space-y-1.5">
            {knowledgeBases.map((kb) => (
              <label
                key={kb.id}
                className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-border/60 bg-muted/15 px-2.5 py-2 text-xs hover:bg-muted/30"
              >
                <input
                  type="checkbox"
                  checked={selectedKbs.includes(kb.id)}
                  onChange={() =>
                    onPatch({ knowledge_base_ids: toggleId(selectedKbs, kb.id) })
                  }
                  className="mt-0.5 size-3.5 accent-primary"
                />
                <span className="min-w-0">
                  <span className="block font-medium text-foreground">{kb.name}</span>
                  <span className="block text-[11px] text-muted-foreground">
                    {kb.embedding_model} · {kb.document_count ?? 0} docs
                  </span>
                </span>
              </label>
            ))}
          </div>
        )}
        {selectedKbs.length > 0 ? (
          <div className="space-y-1">
            <label htmlFor={ragTopKId} className="text-xs font-medium text-muted-foreground">
              RAG Top K Chunks
            </label>
            <Input
              id={ragTopKId}
              type="number"
              min={1}
              max={20}
              value={ragTopK}
              onChange={(event) => {
                const parsed = Number.parseInt(event.target.value, 10)
                if (Number.isFinite(parsed)) {
                  onPatch({ rag_top_k: Math.min(20, Math.max(1, parsed)) })
                }
              }}
            />
          </div>
        ) : null}
      </div>

      <div className="space-y-3 border-t border-border/60 pt-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-muted-foreground">Chat Memory</span>
          <Button
            type="button"
            size="sm"
            variant={memoryEnabled ? 'secondary' : 'outline'}
            aria-label="Toggle chat memory"
            onClick={() => onPatch({ memory_enabled: !memoryEnabled })}
          >
            {memoryEnabled ? 'On' : 'Off'}
          </Button>
        </div>

        {memoryEnabled ? (
          <div className="space-y-2.5">
            <div className="space-y-1">
              <label htmlFor={memorySessionId} className="text-xs font-medium text-muted-foreground">
                Session Key
              </label>
              <Input
                id={memorySessionId}
                value={config.memory_session_key ?? 'default'}
                placeholder="default or {{ trigger.session_id }}"
                onChange={(event) => onPatch({ memory_session_key: event.target.value })}
              />
            </div>
            <div className="space-y-1">
              <label htmlFor={memoryWindowId} className="text-xs font-medium text-muted-foreground">
                History Window (turns)
              </label>
              <Input
                id={memoryWindowId}
                type="number"
                min={1}
                max={50}
                value={memoryWindow}
                onChange={(event) => {
                  const parsed = Number.parseInt(event.target.value, 10)
                  if (Number.isFinite(parsed)) {
                    onPatch({ memory_window: Math.min(50, Math.max(1, parsed)) })
                  }
                }}
              />
            </div>
          </div>
        ) : null}
      </div>

      <div className="space-y-1.5 border-t border-border/60 pt-3">
        <label htmlFor={maxIterationsId} className="text-xs font-medium text-muted-foreground">
          Max Iterations
        </label>
        <Input
          id={maxIterationsId}
          type="number"
          min={1}
          max={20}
          value={maxIterations}
          onChange={(event) => {
            const parsed = Number.parseInt(event.target.value, 10)
            if (Number.isFinite(parsed)) {
              onPatch({ max_iterations: Math.min(20, Math.max(1, parsed)) })
            }
          }}
        />
      </div>

      <div className="flex items-center justify-between gap-2">
        <label className="text-xs font-medium text-muted-foreground">Structured Output</label>
        <Button
          type="button"
          size="sm"
          variant={structuredOutput ? 'secondary' : 'outline'}
          onClick={() => onPatch({ structured_output: !structuredOutput })}
        >
          {structuredOutput ? 'On' : 'Off'}
        </Button>
      </div>
    </div>
  )
}
