import type { Edge, Node } from '@xyflow/react'
import { useId } from 'react'
import { Link } from 'react-router-dom'

import { Input } from '@/components/ui/input'
import { PromptVariableField } from '@/features/workflows/builder/AiModelCredentialFields'
import type { ApprovalNodeConfig, BuilderNodeData } from '@/features/workflows/builder/types'

type ApprovalConfigFieldsProps = {
  nodeId: string
  config: ApprovalNodeConfig
  nodes: Node<BuilderNodeData>[]
  edges: Edge[]
  onPatch: (patch: Record<string, unknown>) => void
}

export function ApprovalConfigFields({
  nodeId,
  config,
  nodes,
  edges,
  onPatch,
}: ApprovalConfigFieldsProps) {
  const assigneeId = useId()

  return (
    <div className="space-y-4">
      <PromptVariableField
        nodeId={nodeId}
        fieldKey="message"
        label="Approval Message"
        value={config.message ?? 'Approval required to continue'}
        placeholder="Explain what the reviewer is approving, e.g. Send reply to {{ trigger.email }}?"
        nodes={nodes}
        edges={edges}
        onPatch={onPatch}
      />

      <div className="space-y-1.5">
        <label htmlFor={assigneeId} className="text-xs font-medium text-muted-foreground">
          Assignee (optional)
        </label>
        <Input
          id={assigneeId}
          value={config.assignee ?? ''}
          placeholder="e.g. ops@company.com or finance-team"
          onChange={(event) => {
            const val = event.target.value
            onPatch({ assignee: val.trim() ? val : null })
          }}
        />
      </div>

      <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-muted-foreground">
        <p className="font-medium text-amber-300">Human-in-the-loop pause</p>
        <p className="mt-1">
          When reached, execution pauses in <span className="font-mono">waiting_approval</span> until
          approved or rejected on the{' '}
          <Link to="/approvals" className="text-primary underline">
            Approvals
          </Link>{' '}
          screen.
        </p>
      </div>
    </div>
  )
}
