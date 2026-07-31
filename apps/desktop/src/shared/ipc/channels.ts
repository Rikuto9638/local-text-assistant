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
    update: 'settings:update',
    getShortcut: 'settings:get-shortcut',
    setShortcut: 'settings:set-shortcut',
    setShortcuts: 'settings:set-shortcuts',
    setModelSelection: 'settings:set-model-selection',
    setVariantInferenceParameters: 'settings:set-variant-inference-parameters',
    setModelCacheDirectory: 'settings:set-model-cache-directory',
    changed: 'settings:changed',
  },
  browserExtension: {
    getDefaultPort: 'browser-extension:get-default-port',
    setPort: 'browser-extension:set-port',
  },
  assistant: {
    setShortcutCaptureActive: 'assistant:set-shortcut-capture-active',
  },
  nativeHelper: {
    getState: 'native-helper:get-state',
    stateChanged: 'native-helper:state-changed',
  },
  surface: {
    stateChanged: 'surface:state-changed',
    rendered: 'surface:rendered',
    setRegions: 'surface:set-regions',
    runAction: 'surface:run-action',
    submitActionParameters: 'surface:submit-action-parameters',
    handleResult: 'surface:handle-result',
    back: 'surface:back',
    dismiss: 'surface:dismiss',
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
} as const
