export const ipcChannels = {
  app: {
    bootstrap: 'app:bootstrap',
    restart: 'app:restart',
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
    downloadState: {
      getSnapshot: 'models:download-state:get-snapshot',
      changed: 'models:download-state:changed',
    },
    download: 'models:download',
    cancelDownload: 'models:cancel-download',
    load: 'models:load',
    unload: 'models:unload',
    removeCached: 'models:remove-cached',
    openStorageDirectory: 'models:open-storage-directory',
  },
  assistant: {
    infer: 'assistant:infer',
  },
} as const
