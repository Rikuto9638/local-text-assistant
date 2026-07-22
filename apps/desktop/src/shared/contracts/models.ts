export type ModelTarget = {
  modelId: string
  variantId: string | null
}

export type ModelCatalogVariant = {
  variantId: string
  displayName: string
  version: number
  cached: boolean
  loaded: boolean
  task: string | null
  deviceType: string | null
  executionProvider: string | null
  fileSizeMb: number | null
  contextLength: number | null
  supportsToolCalling: boolean | null
}

export type ModelCatalogItem = {
  modelId: string
  alias: string
  displayName: string
  publisher: string | null
  task: string | null
  variants: ModelCatalogVariant[]
}

export type ModelCatalogStatus = 'idle' | 'refreshing' | 'ready' | 'error'

export type ModelCatalogSnapshot = {
  status: ModelCatalogStatus
  models: ModelCatalogItem[]
  refreshedAt: string | null
  error: string | null
}

export type ModelDownloadStatus =
  'idle' | 'preparing' | 'downloading' | 'completed' | 'cancelled' | 'error'

export type ModelDownloadSnapshot = {
  status: ModelDownloadStatus
  target: ModelTarget | null
  progress: number | null
  error: string | null
}

export type FoundryRuntimeStatus = 'idle' | 'ready' | 'paused' | 'error'
export type ExecutionProviderStatus = 'idle' | 'preparing' | 'downloading' | 'ready' | 'error'
export type FoundryRuntimeOperation =
  'none' | 'preparing' | 'downloading' | 'loading' | 'unloading' | 'removing'

export type FoundryRuntimeSnapshot = {
  status: FoundryRuntimeStatus
  operation: FoundryRuntimeOperation
  executionProviderStatus: ExecutionProviderStatus
  executionProviderName: string | null
  executionProviderIndex: number | null
  executionProviderTotal: number | null
  executionProviderProgress: number | null
  executionProviderError: string | null
  appDataDirectory: string
  loadedModelId: string | null
  loadedVariantId: string | null
  activeInferenceCount: number
  acceptingInference: boolean
  error: string | null
}
