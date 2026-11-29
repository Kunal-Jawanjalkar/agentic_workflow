import type { Edge, Node } from '@xyflow/react'

import { Button } from '@/components/ui/button'
import {
  CredentialModelFields,
  PromptVariableField,
} from '@/features/workflows/builder/AiModelCredentialFields'
import type { BuilderNodeData, LlmNodeConfig } from '@/features/workflows/builder/types'

type LlmConfigFieldsProps = {
  nodeId: string
  config: LlmNodeConfig
  nodes: Node<BuilderNodeData>[]
  edges: Edge[]
  onPatch: (patch: Record<string, unknown>) => void
}

export function LlmConfigFields({
  nodeId,
  config,
  nodes,
  edges,
  onPatch,
}: LlmConfigFieldsProps) {
  const structuredOutput = config.structured_output === true

  return (
    <div className="space-y-4">
      <CredentialModelFields
        key={nodeId}
        credentialLabel={config.credential_label ?? ''}
        model={config.model ?? ''}
        onPatch={onPatch}
      />

      <PromptVariableField
        nodeId={nodeId}
        fieldKey="prompt"
        label="Prompt"
        value={config.prompt ?? ''}
        placeholder="Write your prompt, e.g. Classify: {{ trigger.body }}"
        nodes={nodes}
        edges={edges}
        onPatch={onPatch}
      />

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
