import type { ActionContentCapture } from '@shared/contracts/context'
import type { AppLanguage } from '@shared/contracts/settings'
import type { AssistantAction } from '@shared/contracts/surface'
import type { ActionAppContext } from '../inference/prompts'

export type AssistantActionExecution = {
  action: AssistantAction
  content: ActionContentCapture
  appContext: ActionAppContext
  language: AppLanguage
}

export interface AssistantActionExecutor {
  /** Yields the generated text in order, so the caller can show it as it arrives. */
  execute(execution: AssistantActionExecution, signal: AbortSignal): AsyncIterable<string>
}
