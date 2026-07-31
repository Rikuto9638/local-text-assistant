import {
  defaultInferenceParameters,
  type InferenceParameters,
  type PersistedSettings,
} from '@shared/contracts/settings'
import type { AssistantSettings } from './dependencies'
import {
  generateVisibleText,
  ModelNotLoadedError,
  type GenerationEvent,
  type GenerationFinishReason,
  type LoadedTextModel,
  type TextGenerationPort,
} from './inference/generation'
import { PromptBudgetExceededError } from './inference/context'
import { buildActionMessages, buildCompletionMessages } from './inference/prompts'
import type { ActionExecution, CompletionExecution } from './model'

const completionOutputTokens = 128
const shortestEcho = 4

type ReadyLoadedTextModel = LoadedTextModel & { contextLength: number }

export type AssistantExecutionErrorCode =
  | 'modelNotLoaded'
  | 'modelContextUnavailable'
  | 'promptBudgetExceeded'
  | 'outputLimitReached'
  | 'emptyResponse'
  | 'generationFailed'

export class AssistantExecutionError extends Error {
  constructor(
    readonly code: AssistantExecutionErrorCode,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options)
    this.name = 'AssistantExecutionError'
  }
}

function modelParameters(settings: PersistedSettings, model: LoadedTextModel): InferenceParameters {
  return (
    settings.models.inferenceParameters[model.modelId]?.[model.variantId] ??
    defaultInferenceParameters
  )
}

function effectiveOutputTokens(
  parameters: InferenceParameters,
  model: LoadedTextModel,
  limit?: number,
): number {
  return Math.min(
    parameters.maxTokens,
    model.maxOutputTokens ?? parameters.maxTokens,
    limit ?? parameters.maxTokens,
  )
}

function requiredModel(generation: TextGenerationPort): ReadyLoadedTextModel {
  const model = generation.getLoadedModel()
  if (!model) {
    throw new AssistantExecutionError('modelNotLoaded', 'No model is loaded.', {
      cause: new ModelNotLoadedError(),
    })
  }
  if (!model.contextLength) {
    throw new AssistantExecutionError(
      'modelContextUnavailable',
      `The context window is unavailable for model ${model.modelId}.`,
    )
  }
  return model as ReadyLoadedTextModel
}

function buildMessages<T>(builder: () => T): T {
  try {
    return builder()
  } catch (error) {
    if (error instanceof PromptBudgetExceededError) {
      throw new AssistantExecutionError(
        'promptBudgetExceeded',
        'The required prompt content exceeds the available input token budget.',
        { cause: error },
      )
    }
    throw error
  }
}

export function removeEchoedPrefix(suggestion: string, before: string): string {
  const suggestionCharacters = Array.from(suggestion)
  const beforeCharacters = Array.from(before)
  const longest = Math.min(suggestionCharacters.length, beforeCharacters.length)
  for (let length = longest; length >= shortestEcho; length -= 1) {
    if (length * 2 < beforeCharacters.length) {
      break
    }
    const suggestionPrefix = suggestionCharacters.slice(0, length).join('')
    const beforeSuffix = beforeCharacters.slice(-length).join('')
    if (suggestionPrefix === beforeSuffix) {
      return suggestionCharacters.slice(length).join('')
    }
  }
  return suggestion
}

export class AssistantExecutor {
  constructor(
    private readonly generation: TextGenerationPort,
    private readonly settings: AssistantSettings,
  ) {}

  executeAction(execution: ActionExecution, signal: AbortSignal): AsyncIterable<GenerationEvent> {
    const model = requiredModel(this.generation)
    const parameters = modelParameters(this.settings.getSnapshot(), model)
    const outputTokens = effectiveOutputTokens(parameters, model)
    const messages = buildMessages(() =>
      buildActionMessages(execution, {
        contextWindowTokens: model.contextLength,
        outputTokens,
        maxInputTokens: parameters.maxInputTokens,
      }),
    )
    return generateVisibleText(
      this.generation,
      messages,
      { ...parameters, maxTokens: outputTokens },
      signal,
    )
  }

  async complete(execution: CompletionExecution, signal: AbortSignal): Promise<string> {
    const model = requiredModel(this.generation)
    const parameters = modelParameters(this.settings.getSnapshot(), model)
    const outputTokens = effectiveOutputTokens(parameters, model, completionOutputTokens)
    const messages = buildMessages(() =>
      buildCompletionMessages(execution, {
        contextWindowTokens: model.contextLength,
        outputTokens,
        maxInputTokens: parameters.maxInputTokens,
      }),
    )
    let text = ''
    let finishReason: GenerationFinishReason | undefined
    for await (const event of generateVisibleText(
      this.generation,
      messages,
      { ...parameters, maxTokens: outputTokens },
      signal,
    )) {
      if (event.type === 'text') {
        text += event.text
        continue
      }
      finishReason = event.reason
    }
    if (signal.aborted || finishReason === 'cancelled') {
      return ''
    }
    if (finishReason === undefined) {
      throw new AssistantExecutionError(
        'generationFailed',
        'Model generation ended without a finish event.',
      )
    }
    if (finishReason === 'length') {
      throw new AssistantExecutionError(
        'outputLimitReached',
        'The completion reached its output token limit.',
      )
    }
    const suggestion = removeEchoedPrefix(text, execution.target.before)
    if (suggestion.length === 0) {
      throw new AssistantExecutionError('emptyResponse', 'The model returned no completion text.')
    }
    return suggestion
  }
}
