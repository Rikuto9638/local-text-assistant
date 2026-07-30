import type { AssistantActionExecution } from '@shared/contracts/assistant-actions'

export type { AssistantActionExecution }

export interface AssistantActionExecutor {
  execute(execution: AssistantActionExecution, signal: AbortSignal): Promise<string>
}
