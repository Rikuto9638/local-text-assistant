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
  selectModelDirectory: () => Promise<string | null>
  onChanged: (listener: (settings: PersistedSettings) => void) => () => void
}

export interface LocalTextAssistantApi {
  app: {
    bootstrap: () => Promise<AppBootstrapSnapshot>
  }
  settings: SettingsApi
}

export interface LegacyAssistantApi {
  infer: (prompt: string) => Promise<string>
  selectModelDirectory: () => Promise<string | null>
}
