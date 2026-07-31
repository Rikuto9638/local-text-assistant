import type { InferenceParameters } from '@shared/contracts/settings'

export type ChatMessage = {
  role: 'system' | 'user'
  content: string
}

export type LoadedModelTarget = {
  modelId: string
  variantId: string
}

export interface TextGenerationPort {
  getLoadedTarget(): LoadedModelTarget | null
  generateText(
    messages: ChatMessage[],
    parameters: InferenceParameters,
    signal: AbortSignal,
  ): AsyncIterable<string>
}

export class ModelNotLoadedError extends Error {
  constructor() {
    super('No model is loaded.')
    this.name = 'ModelNotLoadedError'
  }
}
