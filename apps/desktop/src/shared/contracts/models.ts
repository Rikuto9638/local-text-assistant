import type { ModelThinkingCapability } from '../model-thinking'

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
  maxOutputTokens: number | null
  supportsToolCalling: boolean | null
  thinkingCapability: ModelThinkingCapability | null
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

export type FoundryRuntimeStatus = 'idle' | 'ready' | 'error'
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
  modelCacheDirectory: string
  defaultModelCacheDirectory: string
  loadedModelId: string | null
  loadedVariantId: string | null
  error: string | null
}
