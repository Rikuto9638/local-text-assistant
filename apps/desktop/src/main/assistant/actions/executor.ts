import type { ActionExecution } from '../model'

export type { ActionExecution }

export interface ActionExecutor {
  execute(execution: ActionExecution, signal: AbortSignal): Promise<string>
}
