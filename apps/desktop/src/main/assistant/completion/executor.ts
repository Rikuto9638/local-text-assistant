import type { EditableContextCapture } from '@shared/contracts/context'
import type { AppLanguage } from '@shared/contracts/settings'

export type CompletionExecution = {
  context: EditableContextCapture
  language: AppLanguage
}

export interface CompletionExecutor {
  complete(execution: CompletionExecution, signal: AbortSignal): Promise<string>
}
