import {
  defaultContextCaptureLimits,
  defaultKeyboardShortcuts,
  defaultLongTextWarningLimit,
  shortcutIds,
  type PersistedSettings,
  type ShortcutSettings,
} from '@shared/contracts/settings'

export function createDefaultSettings(): PersistedSettings {
  return {
    language: 'en',
    ui: {
      sidebarOpen: true,
    },
    browserExtension: {
      port: null,
    },
    profile: {
      personalContext: '',
      responseGuidelines: '',
    },
    assistant: {
      enabled: true,
      features: {
        readingAssistance: true,
        writingAssistance: true,
        autocomplete: true,
        clipboard: true,
        formFilling: true,
      },
      autocomplete: {
        delayMs: 500,
      },
      writing: {
        longTextWarningLimit: defaultLongTextWarningLimit,
      },
      contextCapture: { ...defaultContextCaptureLimits },
    },
    shortcuts: Object.fromEntries(
      shortcutIds.map((shortcutId) => [
        shortcutId,
        {
          ...defaultKeyboardShortcuts[shortcutId],
          modifiers: [...defaultKeyboardShortcuts[shortcutId].modifiers],
        },
      ]),
    ) as ShortcutSettings,
    models: {
      selectedModelId: null,
      selectedVariantId: null,
      hasAppliedSelection: false,
      cacheDirectory: null,
      inferenceParameters: {},
    },
  }
}
