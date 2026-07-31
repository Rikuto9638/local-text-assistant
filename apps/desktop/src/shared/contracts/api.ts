import type {
  FoundryRuntimeSnapshot,
  ModelCatalogSnapshot,
  ModelDownloadSnapshot,
  ModelTarget,
} from './models'
import type {
  InferenceParameters,
  KeyboardShortcut,
  ModelSelection,
  PersistedSettings,
  ShortcutId,
  ShortcutSettingsPatch,
  SettingsPatch,
} from './settings'
import type { NativeHelperState } from './native-helper'
import type {
  SurfaceActionInput,
  SurfaceBackInput,
  SurfaceDismissInput,
  SurfaceParametersInput,
  SurfacePlacement,
  SurfaceRegionsInput,
  SurfaceRenderedInput,
  SurfaceResultCommandInput,
  SurfaceViewState,
} from './surface'

export type AppBootstrapSnapshot = {
  settings: PersistedSettings
}

export interface SettingsApi {
  getSnapshot: () => Promise<PersistedSettings>
  updateSettings: (patch: SettingsPatch) => Promise<PersistedSettings>
  getShortcut: (shortcutId: ShortcutId) => Promise<KeyboardShortcut>
  setShortcut: (shortcutId: ShortcutId, shortcut: KeyboardShortcut) => Promise<PersistedSettings>
  setShortcuts: (shortcuts: ShortcutSettingsPatch) => Promise<PersistedSettings>
  setModelSelection: (selection: ModelSelection) => Promise<PersistedSettings>
  setVariantInferenceParameters: (
    modelId: string,
    variantId: string,
    parameters: Partial<InferenceParameters>,
  ) => Promise<PersistedSettings>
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
  browserExtension: {
    getDefaultPort: () => Promise<number>
    setPort: (port: number | null) => Promise<PersistedSettings>
  }
  assistant: {
    setShortcutCaptureActive: (active: boolean) => Promise<void>
  }
  models: ModelsApi
  nativeHelper: {
    getState: () => Promise<NativeHelperState>
    onStateChanged: (listener: (state: NativeHelperState) => void) => () => void
  }
  surface: {
    onStateChanged: (listener: (state: SurfaceViewState | null) => void) => () => void
    rendered: (input: SurfaceRenderedInput) => Promise<SurfacePlacement | null>
    setRegions: (input: SurfaceRegionsInput) => Promise<void>
    runAction: (input: SurfaceActionInput) => Promise<void>
    submitActionParameters: (input: SurfaceParametersInput) => Promise<void>
    handleResult: (input: SurfaceResultCommandInput) => Promise<void>
    back: (input: SurfaceBackInput) => Promise<void>
    dismiss: (input: SurfaceDismissInput) => Promise<void>
  }
}
