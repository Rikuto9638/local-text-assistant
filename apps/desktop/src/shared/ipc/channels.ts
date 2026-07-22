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
    setModelStorageDirectory: 'settings:set-model-storage-directory',
    selectModelDirectory: 'settings:select-model-directory',
    changed: 'settings:changed',
  },
  models: {
    catalog: {
      refresh: 'models:catalog:refresh',
      getSnapshot: 'models:catalog:get-snapshot',
      changed: 'models:catalog:changed',
    },
    runtime: {
      getSnapshot: 'models:runtime:get-snapshot',
      changed: 'models:runtime:changed',
    },
    download: 'models:download',
    load: 'models:load',
    unload: 'models:unload',
  },
  assistant: {
    infer: 'assistant:infer',
  },
} as const
