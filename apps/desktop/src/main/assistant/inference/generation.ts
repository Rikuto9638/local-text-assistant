import type { InferenceParameters } from '@shared/contracts/settings'
import { getModelThinkingInstruction } from '@shared/model-thinking'
import { ReasoningFilter } from './reasoning'

export type ChatMessage = {
  role: 'system' | 'user' | 'assistant'
  content: string
}

export type LoadedTextModel = {
  modelId: string
  variantId: string
  contextLength: number | null
  maxOutputTokens: number | null
}

export type GenerationFinishReason = 'stop' | 'length' | 'cancelled' | 'unknown'

export type GenerationEvent =
  { type: 'text'; text: string } | { type: 'finish'; reason: GenerationFinishReason }

export interface TextGenerationPort {
  getLoadedModel(): LoadedTextModel | null
  generate(
    messages: ChatMessage[],
    parameters: InferenceParameters,
    signal: AbortSignal,
  ): AsyncIterable<GenerationEvent>
}

export class ModelNotLoadedError extends Error {
  constructor() {
    super('No model is loaded.')
    this.name = 'ModelNotLoadedError'
  }
}

function addSystemInstruction(messages: ChatMessage[], instruction: string): ChatMessage[] {
  const systemIndex = messages.findIndex((message) => message.role === 'system')
  if (systemIndex < 0) {
    return [{ role: 'system', content: instruction }, ...messages]
  }

  return messages.map((message, index) =>
    index === systemIndex
      ? { ...message, content: `${message.content}\n\n${instruction}` }
      : message,
  )
}

export async function* generateVisibleText(
  generation: TextGenerationPort,
  messages: ChatMessage[],
  parameters: InferenceParameters,
  signal: AbortSignal,
): AsyncGenerator<GenerationEvent> {
  const loadedModel = generation.getLoadedModel()
  const thinkingInstruction = loadedModel
    ? getModelThinkingInstruction(loadedModel.modelId, parameters.thinking)
    : null
  const adaptedMessages = thinkingInstruction
    ? addSystemInstruction(messages, thinkingInstruction)
    : messages
  const filter = new ReasoningFilter(parameters.thinking !== 'off')

  for await (const event of generation.generate(adaptedMessages, parameters, signal)) {
    if (event.type === 'finish') {
      const remaining = filter.flush()
      if (remaining) {
        yield { type: 'text', text: remaining }
      }
      yield event
      return
    }

    const visible = filter.push(event.text)
    if (visible) {
      yield { type: 'text', text: visible }
    }
  }

  const remaining = filter.flush()
  if (remaining) {
    yield { type: 'text', text: remaining }
  }
}
