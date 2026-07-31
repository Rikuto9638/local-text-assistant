import {
  defaultInferenceParameters,
  type InferenceParameters,
  type PersistedSettings,
} from '@shared/contracts/settings'

import type { ChatMessage, TextGenerationPort } from './ports'
import { ReasoningFilter } from './reasoning'

/** Returns the parameters saved for the loaded model variant, or null when no model is loaded. */
export function loadedInferenceParameters(
  generation: TextGenerationPort,
  settings: PersistedSettings,
): InferenceParameters | null {
  const target = generation.getLoadedTarget()
  if (!target) {
    return null
  }
  return (
    settings.models.inferenceParameters[target.modelId]?.[target.variantId] ??
    defaultInferenceParameters
  )
}

export async function* generateVisibleText(
  generation: TextGenerationPort,
  messages: ChatMessage[],
  parameters: InferenceParameters,
  signal: AbortSignal,
): AsyncGenerator<string> {
  const filter = new ReasoningFilter(parameters.thinking)
  for await (const delta of generation.generateText(messages, parameters, signal)) {
    const visible = filter.push(delta)
    if (visible) {
      yield visible
    }
  }

  const remaining = filter.flush()
  if (remaining) {
    yield remaining
  }
}
