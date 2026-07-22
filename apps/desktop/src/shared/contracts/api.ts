import type {
  FoundryRuntimeSnapshot,
  ModelCatalogSnapshot,
  ModelDownloadSnapshot,
  ModelTarget,
} from './models'
import type {
  AppLanguage,
  AssistantFeature,
  ModelSelection,
  PersistedSettings,
} from './settings'

export type AppBootstrapSnapshot = {
  settings: PersistedSettings
}

export interface SettingsApi {
  getSnapshot: () => Promise<PersistedSettings>
  setLanguage: (language: AppLanguage) => Promise<PersistedSettings>
  setAssistantEnabled: (enabled: boolean) => Promise<PersistedSettings>
  setFeatureEnabled: (
    feature: AssistantFeature,
    enabled: boolean,
  ) => Promise<PersistedSettings>
  setModelSelection: (selection: ModelSelection) => Promise<PersistedSettings>
  setModelStorageDirectory: (directory: string) => Promise<PersistedSettings>
  selectModelDirectory: () => Promise<string | null>
  onChanged: (listener: (settings: PersistedSettings) => void) => () => void
}

export interface ModelsApi {
  refreshCatalog: () => Promise<ModelCatalogSnapshot>
  getCatalogSnapshot: () => Promise<ModelCatalogSnapshot>
  getRuntimeSnapshot: () => Promise<FoundryRuntimeSnapshot>
  getDownloadSnapshot: () => Promise<ModelDownloadSnapshot>
  downloadModel: (target: ModelTarget) => Promise<void>
  cancelDownload: () => Promise<void>
  loadModel: (target: ModelTarget) => Promise<void>
  unloadModel: () => Promise<void>
  removeCachedModel: (target: ModelTarget) => Promise<void>
  openStorageDirectory: () => Promise<void>
  onCatalogChanged: (listener: (snapshot: ModelCatalogSnapshot) => void) => () => void
  onRuntimeChanged: (listener: (snapshot: FoundryRuntimeSnapshot) => void) => () => void
  onDownloadChanged: (listener: (snapshot: ModelDownloadSnapshot) => void) => () => void
}

export interface LocalTextAssistantApi {
  app: {
    bootstrap: () => Promise<AppBootstrapSnapshot>
  }
  settings: SettingsApi
  models: ModelsApi
}

export interface LegacyAssistantApi {
  infer: (prompt: string) => Promise<string>
  selectModelDirectory: () => Promise<string | null>
}
