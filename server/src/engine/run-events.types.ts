import { Prisma } from '../generated/prisma/client'

export interface SerializedNodeRun {
  id: string
  run_id: string
  node_id: string
  node_type: string
  status: string
  input: unknown
  output: unknown
  error: string | null
  attempt: number
  started_at: string | null
  finished_at: string | null
  created_at: string
}

export interface SerializedWorkflowRun {
  id: string
  workflow_id: string
  workflow_version_id: string
  workflow_name?: string
  status: string
  trigger_type: string
  is_test: boolean
  trigger_input: unknown
  output: unknown
  error: string | null
  started_at: string | null
  finished_at: string | null
  created_at: string
}

export type RunStreamEvent =
  | {
      type: 'run.upserted'
      ownerId: string
      workflowId: string
      run: SerializedWorkflowRun
    }
  | {
      type: 'node_run.upserted'
      ownerId: string
      workflowId: string
      runId: string
      nodeRun: SerializedNodeRun
    }

function toOptionalIso(value: Date | string | null | undefined): string | null {
  if (value instanceof Date) {
    return value.toISOString()
  }
  if (typeof value === 'string') {
    return value
  }
  return null
}

function toIso(value: Date | string | null | undefined): string {
  return toOptionalIso(value) ?? new Date().toISOString()
}

export function serializeWorkflowRun(
  run: {
    id: string
    workflow_id: string
    workflow_version_id: string
    status: string
    trigger_type: string
    is_test: boolean
    trigger_input: Prisma.JsonValue
    output: Prisma.JsonValue | null
    error: string | null
    started_at: Date | string | null
    finished_at: Date | string | null
    created_at: Date | string
  },
  workflowName?: string,
): SerializedWorkflowRun {
  return {
    id: run.id,
    workflow_id: run.workflow_id,
    workflow_version_id: run.workflow_version_id,
    ...(workflowName !== undefined ? { workflow_name: workflowName } : {}),
    status: run.status,
    trigger_type: run.trigger_type,
    is_test: run.is_test,
    trigger_input: run.trigger_input,
    output: run.output,
    error: run.error,
    started_at: toOptionalIso(run.started_at),
    finished_at: toOptionalIso(run.finished_at),
    created_at: toIso(run.created_at),
  }
}

export function serializeNodeRun(nodeRun: {
  id: string
  run_id: string
  node_id: string
  node_type: string
  status: string
  input: Prisma.JsonValue
  output: Prisma.JsonValue | null
  error: string | null
  attempt: number
  started_at: Date | string | null
  finished_at: Date | string | null
  created_at: Date | string
}): SerializedNodeRun {
  return {
    id: nodeRun.id,
    run_id: nodeRun.run_id,
    node_id: nodeRun.node_id,
    node_type: nodeRun.node_type,
    status: nodeRun.status,
    input: nodeRun.input,
    output: nodeRun.output,
    error: nodeRun.error,
    attempt: nodeRun.attempt,
    started_at: toOptionalIso(nodeRun.started_at),
    finished_at: toOptionalIso(nodeRun.finished_at),
    created_at: toIso(nodeRun.created_at),
  }
}
