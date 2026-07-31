import type { UserProfile } from '@shared/contracts/settings'
import type { AssistantModelContext, LanguagePolicy } from '../model'

export type CompletionExecution = {
  context: AssistantModelContext
  profile: UserProfile
  language: LanguagePolicy
}

export interface CompletionExecutor {
  complete(execution: CompletionExecution, signal: AbortSignal): Promise<string>
}
