import { HttpStatus, Injectable } from '@nestjs/common'

import { HttpDetailException } from '../common/http-detail.exception'

import { AgentNodeExecutor } from './agent-node'
import { ApprovalNodeExecutor } from './approval-node'
import { ConditionNodeExecutor } from './condition-node'
import { HttpNodeExecutor } from './http-node'
import { LlmNodeExecutor } from './llm-node'
import { NodeExecutor, NodeTypeDescriptor } from './node.types'
import { NotifyNodeExecutor } from './notify-node'
import { TriggerNodeExecutor } from './trigger-node'

function executorKey(type: string, version: number): string {
  return `${type}@${version}`
}

@Injectable()
export class NodeRegistryService {
  private readonly executors = new Map<string, NodeExecutor<unknown>>()
  private readonly descriptors: NodeTypeDescriptor[]

  constructor(
    triggerNode: TriggerNodeExecutor,
    llmNode: LlmNodeExecutor,
    agentNode: AgentNodeExecutor,
    conditionNode: ConditionNodeExecutor,
    httpNode: HttpNodeExecutor,
    approvalNode: ApprovalNodeExecutor,
    notifyNode: NotifyNodeExecutor,
  ) {
    const registered: NodeExecutor<unknown>[] = [
      triggerNode,
      llmNode,
      agentNode,
      conditionNode,
      httpNode,
      approvalNode,
      notifyNode,
    ]

    for (const executor of registered) {
      const { type, version } = executor.descriptor
      this.executors.set(executorKey(type, version), executor)
    }

    this.descriptors = registered.map((executor) => executor.descriptor)
  }

  listDescriptors(): NodeTypeDescriptor[] {
    return this.descriptors
  }

  getExecutor(type: string, version = 1): NodeExecutor<unknown> | undefined {
    return this.executors.get(executorKey(type, version))
  }

  getExecutorOrThrow(type: string, version = 1): NodeExecutor<unknown> {
    const executor = this.getExecutor(type, version)
    if (!executor) {
      throw new HttpDetailException(
        HttpStatus.BAD_REQUEST,
        `Unsupported node type "${type}" (v${version})`,
      )
    }
    return executor
  }

  hasExecutor(type: string, version = 1): boolean {
    return this.executors.has(executorKey(type, version))
  }
}
