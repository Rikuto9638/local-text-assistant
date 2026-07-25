import type {
  AutocompleteRequest,
  InferenceCancelledEvent,
  InferenceCompletedEvent,
  InferenceDeltaEvent,
  InferenceFailedEvent,
  SelectedTextActionRequest,
} from './inference'
import type {
  FoundryRuntimeSnapshot,
  ModelCatalogSnapshot,
  ModelDownloadSnapshot,
  ModelTarget,
} from './models'
import type { AppLanguage, AssistantFeature, ModelSelection, PersistedSettings } from './settings'

export type AppBootstrapSnapshot = {
  settings: PersistedSettings
}

export interface SettingsApi {
  getSnapshot: () => Promise<PersistedSettings>
  setLanguage: (language: AppLanguage) => Promise<PersistedSettings>
  setAssistantEnabled: (enabled: boolean) => Promise<PersistedSettings>
  setFeatureEnabled: (feature: AssistantFeature, enabled: boolean) => Promise<PersistedSettings>
  setModelSelection: (selection: ModelSelection) => Promise<PersistedSettings>
  setModelCacheDirectory: (
    directory: string | null,
    moveExistingCache: boolean,
  ) => Promise<PersistedSettings>
  onChanged: (listener: (settings: PersistedSettings) => void) => () => void
}

export interface ModelsApi {
  prepareExecutionProviders: () => Promise<void>
  refreshCatalog: () => Promise<ModelCatalogSnapshot>
  getCatalogSnapshot: () => Promise<ModelCatalogSnapshot>
  getRuntimeSnapshot: () => Promise<FoundryRuntimeSnapshot>
  getDownloadSnapshot: () => Promise<ModelDownloadSnapshot>
  downloadModel: (target: ModelTarget) => Promise<void>
  cancelDownload: () => Promise<void>
  loadModel: (target: ModelTarget) => Promise<void>
  unloadModel: () => Promise<void>
  removeCachedModel: (target: ModelTarget) => Promise<void>
  openModelCacheDirectory: () => Promise<void>
  onCatalogChanged: (listener: (snapshot: ModelCatalogSnapshot) => void) => () => void
  onRuntimeChanged: (listener: (snapshot: FoundryRuntimeSnapshot) => void) => () => void
  onDownloadChanged: (listener: (snapshot: ModelDownloadSnapshot) => void) => () => void
}

export interface InferenceApi {
  startAutocomplete: (request: AutocompleteRequest) => Promise<void>
  startSelectedTextAction: (request: SelectedTextActionRequest) => Promise<void>
  cancel: (requestId: string) => Promise<void>
  onDelta: (listener: (event: InferenceDeltaEvent) => void) => () => void
  onCompleted: (listener: (event: InferenceCompletedEvent) => void) => () => void
  onFailed: (listener: (event: InferenceFailedEvent) => void) => () => void
  onCancelled: (listener: (event: InferenceCancelledEvent) => void) => () => void
}

export interface RendererApi {
  app: {
    bootstrap: () => Promise<AppBootstrapSnapshot>
    restart: () => Promise<void>
    selectAppDataDirectory: () => Promise<string | null>
    selectModelCacheDirectory: () => Promise<string | null>
    validateAppDataDirectory: (directory: string) => Promise<void>
    validateModelCacheDirectory: (directory: string) => Promise<void>
    setAppDataDirectory: (directory: string) => Promise<void>
  }
  settings: SettingsApi
  models: ModelsApi
  inference: InferenceApi
}
