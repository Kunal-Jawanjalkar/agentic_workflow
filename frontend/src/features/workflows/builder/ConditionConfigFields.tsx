import type { Edge, Node } from '@xyflow/react'

import { Button } from '@/components/ui/button'
import { PromptVariableField } from '@/features/workflows/builder/AiModelCredentialFields'
import type { BuilderNodeData, ConditionNodeConfig } from '@/features/workflows/builder/types'

const CONDITION_OPERATORS = [
  { label: '==', snippet: ' == ' },
  { label: '!=', snippet: ' != ' },
  { label: '>', snippet: ' > ' },
  { label: '<', snippet: ' < ' },
  { label: 'contains', snippet: ' contains ""' },
  { label: '&&', snippet: ' && ' },
  { label: '||', snippet: ' || ' },
] as const

type ConditionConfigFieldsProps = {
  nodeId: string
  config: ConditionNodeConfig
  nodes: Node<BuilderNodeData>[]
  edges: Edge[]
  onPatch: (patch: Record<string, unknown>) => void
}

export function ConditionConfigFields({
  nodeId,
  config,
  nodes,
  edges,
  onPatch,
}: ConditionConfigFieldsProps) {
  const expression = config.expression ?? ''

  return (
    <div className="space-y-4">
      <PromptVariableField
        nodeId={nodeId}
        fieldKey="expression"
        label="Condition Expression"
        value={expression}
        placeholder='e.g. parsed.urgent == true && trigger.amount > 100'
        nodes={nodes}
        edges={edges}
        onPatch={onPatch}
      />

      <div className="space-y-1.5">
        <span className="text-xs font-medium text-muted-foreground">Insert operator</span>
        <div className="flex flex-wrap gap-1.5">
          {CONDITION_OPERATORS.map((op) => (
            <Button
              key={op.label}
              type="button"
              variant="outline"
              size="xs"
              onClick={() => onPatch({ expression: `${expression}${op.snippet}` })}
              className="font-mono text-[11px]"
            >
              {op.label}
            </Button>
          ))}
        </div>
      </div>

      <div className="rounded-lg border border-border/60 bg-muted/20 p-3 text-xs text-muted-foreground space-y-1">
        <p className="font-medium text-foreground">Branch outputs</p>
        <p>
          <span className="font-mono text-emerald-400">yes</span> (right handle) runs when the
          expression evaluates truthy; <span className="font-mono text-amber-400">no</span> (bottom
          handle) runs otherwise.
        </p>
        <p className="text-[11px]">
          Supports <code className="font-mono">==</code>, <code className="font-mono">!=</code>,{' '}
          <code className="font-mono">&gt;</code>, <code className="font-mono">&lt;</code>,{' '}
          <code className="font-mono">contains</code>, <code className="font-mono">&amp;&amp;</code>
          , <code className="font-mono">||</code>, and <code className="font-mono">!</code>.
        </p>
      </div>
    </div>
  )
}
