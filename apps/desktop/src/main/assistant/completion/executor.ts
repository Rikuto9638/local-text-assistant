import type { AssistantModelContext, LanguagePolicy } from '@shared/contracts/assistant-actions'
import type { UserProfile } from '@shared/contracts/settings'

export type CompletionExecution = {
  context: AssistantModelContext
  profile: UserProfile
  language: LanguagePolicy
}

export interface CompletionExecutor {
  complete(execution: CompletionExecution, signal: AbortSignal): Promise<string>
}
