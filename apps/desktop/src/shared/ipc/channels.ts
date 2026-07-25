export const ipcChannels = {
  app: {
    bootstrap: 'app:bootstrap',
    restart: 'app:restart',
    selectAppDataDirectory: 'app:select-app-data-directory',
    selectModelCacheDirectory: 'app:select-model-cache-directory',
    validateAppDataDirectory: 'app:validate-app-data-directory',
    validateModelCacheDirectory: 'app:validate-model-cache-directory',
    setAppDataDirectory: 'app:set-app-data-directory',
  },
  settings: {
    getSnapshot: 'settings:get-snapshot',
    setLanguage: 'settings:set-language',
    setAssistantEnabled: 'settings:set-assistant-enabled',
    setFeatureEnabled: 'settings:set-feature-enabled',
    setModelSelection: 'settings:set-model-selection',
    setModelCacheDirectory: 'settings:set-model-cache-directory',
    changed: 'settings:changed',
  },
  models: {
    executionProviders: {
      prepare: 'models:execution-providers:prepare',
    },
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
    openModelCacheDirectory: 'models:open-model-cache-directory',
  },
  inference: {
    startAutocomplete: 'inference:start-autocomplete',
    startSelectedTextAction: 'inference:start-selected-text-action',
    cancel: 'inference:cancel',
    delta: 'inference:delta',
    completed: 'inference:completed',
    failed: 'inference:failed',
    cancelled: 'inference:cancelled',
  },
} as const
