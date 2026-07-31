import type { AssistantSettings } from '../dependencies'
import { generateVisibleText, loadedInferenceParameters } from '../inference/generation'
import { ModelNotLoadedError, type TextGenerationPort } from '../inference/ports'
import { buildActionMessages, withThinkingDisabled } from '../inference/prompts'
import type { AssistantActionExecution, AssistantActionExecutor } from './executor'

export class ModelAssistantActionExecutor implements AssistantActionExecutor {
  constructor(
    private readonly generation: TextGenerationPort,
    private readonly settings: AssistantSettings,
  ) {}

  execute(
    { action, content, appContext, language }: AssistantActionExecution,
    signal: AbortSignal,
  ): AsyncIterable<string> {
    const settings = this.settings.getSnapshot()
    const parameters = loadedInferenceParameters(this.generation, settings)
    if (!parameters) {
      throw new ModelNotLoadedError()
    }

    const messages = buildActionMessages(action, content, appContext, settings.profile, language)
    return generateVisibleText(
      this.generation,
      parameters.thinking ? messages : withThinkingDisabled(messages),
      parameters,
      signal,
    )
  }
}
