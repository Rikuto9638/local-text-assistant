export const ipcChannels = {
  app: {
    bootstrap: 'app:bootstrap',
  },
  settings: {
    getSnapshot: 'settings:get-snapshot',
    setLanguage: 'settings:set-language',
    setAssistantEnabled: 'settings:set-assistant-enabled',
    setFeatureEnabled: 'settings:set-feature-enabled',
    setModelSelection: 'settings:set-model-selection',
    selectModelDirectory: 'settings:select-model-directory',
    changed: 'settings:changed',
  },
  assistant: {
    infer: 'assistant:infer',
  },
} as const
