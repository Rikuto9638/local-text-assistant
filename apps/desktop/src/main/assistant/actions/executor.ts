import type { ActionExecution } from '@shared/contracts/assistant-actions'

export type { ActionExecution }

export interface ActionExecutor {
  execute(execution: ActionExecution, signal: AbortSignal): Promise<string>
}
