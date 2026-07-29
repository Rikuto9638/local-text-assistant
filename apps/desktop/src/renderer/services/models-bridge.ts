import { useModelsStore } from '@renderer/stores/models-store'
import { useSettingsStore } from '@renderer/stores/settings-store'
import type {
  FoundryRuntimeSnapshot,
  ModelCatalogSnapshot,
  ModelDownloadSnapshot,
} from '@shared/contracts/models'

let initializationPromise: Promise<void> | null = null
let unsubscribeFromCatalog: (() => void) | null = null
let unsubscribeFromRuntime: (() => void) | null = null
let unsubscribeFromDownload: (() => void) | null = null
let lifecycleVersion = 0
let latestCatalogSnapshot: ModelCatalogSnapshot | null = null
let latestRuntimeSnapshot: FoundryRuntimeSnapshot | null = null
let latestDownloadSnapshot: ModelDownloadSnapshot | null = null

function ensureSubscriptions(): void {
  unsubscribeFromCatalog ??= renderer.models.onCatalogChanged((snapshot) => {
    latestCatalogSnapshot = snapshot
    useModelsStore.getState().replaceCatalogSnapshot(snapshot)
  })
  unsubscribeFromRuntime ??= renderer.models.onRuntimeChanged((snapshot) => {
    latestRuntimeSnapshot = snapshot
    useModelsStore.getState().replaceRuntimeSnapshot(snapshot)
  })
  unsubscribeFromDownload ??= renderer.models.onDownloadChanged((snapshot) => {
    latestDownloadSnapshot = snapshot
    useModelsStore.getState().replaceDownloadSnapshot(snapshot)
  })
}

function isAppliedModelCached(snapshot: ModelCatalogSnapshot): boolean {
  const settings = useSettingsStore.getState().committedSettings
  if (!settings?.models.hasAppliedSelection || !settings.models.selectedModelId) {
    return false
  }

  const model = snapshot.models.find(
    (candidate) => candidate.modelId === settings.models.selectedModelId,
  )
  if (!model) {
    return false
  }

  if (settings.models.selectedVariantId) {
    return model.variants.some(
      (variant) => variant.variantId === settings.models.selectedVariantId && variant.cached,
    )
  }

  return model.variants.some((variant) => variant.cached)
}

async function refreshCatalogAndRestoreAppliedModel(version: number): Promise<void> {
  try {
    const catalogSnapshot = await useModelsStore.getState().refreshCatalog()
    if (version !== lifecycleVersion || !isAppliedModelCached(catalogSnapshot)) {
      return
    }

    const settings = useSettingsStore.getState().committedSettings
    if (!settings?.models.selectedModelId) {
      return
    }

    const runtime = useModelsStore.getState().runtimeSnapshot
    if (runtime.loadedModelId) {
      return
    }

    await useModelsStore.getState().loadModel({
      modelId: settings.models.selectedModelId,
      variantId: settings.models.selectedVariantId,
    })
  } catch (error) {
    console.error('Failed to refresh the model catalog or restore the applied model.', error)
  }
}

async function prepareExecutionProvidersAndRefreshCatalog(version: number): Promise<void> {
  try {
    await useModelsStore.getState().prepareExecutionProviders()
  } catch (error) {
    console.error('Failed to prepare Foundry Local execution providers.', error)
    return
  }

  if (version !== lifecycleVersion) {
    return
  }

  await refreshCatalogAndRestoreAppliedModel(version)
}

export function initializeModelsBridge(): Promise<void> {
  if (initializationPromise) {
    return initializationPromise
  }

  ensureSubscriptions()
  const version = lifecycleVersion
  const operation = Promise.all([
    renderer.models.getCatalogSnapshot(),
    renderer.models.getRuntimeSnapshot(),
    renderer.models.getDownloadSnapshot(),
  ]).then(([catalogSnapshot, runtimeSnapshot, downloadSnapshot]) => {
    if (version !== lifecycleVersion) {
      return
    }

    const store = useModelsStore.getState()
    store.replaceCatalogSnapshot(latestCatalogSnapshot ?? catalogSnapshot)
    store.replaceRuntimeSnapshot(latestRuntimeSnapshot ?? runtimeSnapshot)
    store.replaceDownloadSnapshot(latestDownloadSnapshot ?? downloadSnapshot)

    void prepareExecutionProvidersAndRefreshCatalog(version)
  })

  initializationPromise = operation.catch((error: unknown) => {
    if (version === lifecycleVersion) {
      initializationPromise = null
    }
    throw error
  })
  return initializationPromise
}

export function disposeModelsBridge(): void {
  lifecycleVersion += 1
  unsubscribeFromCatalog?.()
  unsubscribeFromRuntime?.()
  unsubscribeFromDownload?.()
  unsubscribeFromCatalog = null
  unsubscribeFromRuntime = null
  unsubscribeFromDownload = null
  initializationPromise = null
  latestCatalogSnapshot = null
  latestRuntimeSnapshot = null
  latestDownloadSnapshot = null
}
