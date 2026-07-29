import type { ActionContentCapture } from '@shared/contracts/context'
import type { AppLanguage } from '@shared/contracts/settings'
import type { AssistantAction } from '@shared/contracts/surface'

export type AssistantActionExecution = {
  action: AssistantAction
  content: ActionContentCapture
  language: AppLanguage
}

export interface AssistantActionExecutor {
  execute(execution: AssistantActionExecution, signal: AbortSignal): Promise<string>
}
