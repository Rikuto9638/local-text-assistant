import { getRuntimePaths } from '@main/runtime-paths'
import type { PersistedSettings } from '@shared/contracts/settings'

export function createDefaultSettings(): PersistedSettings {
  return {
    schemaVersion: 1,
    language: 'en',
    assistant: {
      enabled: true,
      features: {
        autocomplete: true,
        selectedText: true,
        clipboard: false,
        formFilling: false,
      },
    },
    models: {
      selectedModelId: 'phi-4-mini',
      selectedVariantId: null,
      storageDirectory: getRuntimePaths().models,
    },
  }
}
