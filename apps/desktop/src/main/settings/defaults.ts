import { getRuntimePaths } from '@main/runtime-paths'
import type { PersistedSettings } from '@shared/contracts/settings'

export function createDefaultSettings(): PersistedSettings {
  return {
    schemaVersion: 2,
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
      selectedModelId: null,
      selectedVariantId: null,
      hasAppliedSelection: false,
      storageDirectory: getRuntimePaths().models,
    },
  }
}
