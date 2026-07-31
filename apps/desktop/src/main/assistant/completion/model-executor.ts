import type { AssistantSettings } from '../dependencies'
import { generateVisibleText, loadedInferenceParameters } from '../inference/generation'
import type { TextGenerationPort } from '../inference/ports'
import { buildCompletionMessages, withThinkingDisabled } from '../inference/prompts'
import type { CompletionExecution, CompletionExecutor } from './executor'

// Inline suggestions are a sentence or two, so they never need the budget an action gets.
const maxCompletionTokens = 64

/** Shorter than a word, an overlap is as likely a real repetition: "ha" continued by "ha!". */
const shortestEcho = 4

/**
 * Models often restate what the user already typed before continuing it. Inserting that would
 * duplicate text in the document, so drop the repeated prefix. It only counts as a repeat when it
 * covers at least half of the typed text: a shorter overlap is usually a genuine continuation,
 * as in "とても" followed by "もどかしい".
 */
function withoutEchoedText(suggestion: string, typed: string): string {
  const longest = Math.min(suggestion.length, typed.length)
  for (let length = longest; length >= shortestEcho && length * 2 >= typed.length; length -= 1) {
    if (typed.endsWith(suggestion.slice(0, length))) {
      return suggestion.slice(length)
    }
  }
  return suggestion
}

export class ModelCompletionExecutor implements CompletionExecutor {
  constructor(
    private readonly generation: TextGenerationPort,
    private readonly settings: AssistantSettings,
  ) {}

  async complete({ context, language }: CompletionExecution, signal: AbortSignal): Promise<string> {
    const settings = this.settings.getSnapshot()
    const parameters = loadedInferenceParameters(this.generation, settings)
    if (!parameters) {
      return ''
    }

    const messages = buildCompletionMessages(context, settings.profile, language)
    let text = ''
    for await (const delta of generateVisibleText(
      this.generation,
      parameters.thinking ? messages : withThinkingDisabled(messages),
      { ...parameters, maxTokens: Math.min(parameters.maxTokens, maxCompletionTokens) },
      signal,
    )) {
      text += delta
    }

    return withoutEchoedText(text, context.input.before).trimEnd()
  }
}
