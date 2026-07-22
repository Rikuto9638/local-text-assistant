import type {
  FoundryRuntimeSnapshot,
  ModelCatalogSnapshot,
} from '@shared/contracts/models'
import { useModelsStore } from '@renderer/stores/models-store'
import { useSettingsStore } from '@renderer/stores/settings-store'

let initializationPromise: Promise<void> | null = null
let unsubscribeFromCatalog: (() => void) | null = null
let unsubscribeFromRuntime: (() => void) | null = null
let lifecycleVersion = 0
let latestCatalogSnapshot: ModelCatalogSnapshot | null = null
let latestRuntimeSnapshot: FoundryRuntimeSnapshot | null = null

function ensureSubscriptions(): void {
  unsubscribeFromCatalog ??= window.localTextAssistant.models.onCatalogChanged((snapshot) => {
    latestCatalogSnapshot = snapshot
    useModelsStore.getState().replaceCatalogSnapshot(snapshot)
  })
  unsubscribeFromRuntime ??= window.localTextAssistant.models.onRuntimeChanged((snapshot) => {
    latestRuntimeSnapshot = snapshot
    useModelsStore.getState().replaceRuntimeSnapshot(snapshot)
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
      (variant) =>
        variant.variantId === settings.models.selectedVariantId && variant.cached,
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

export function initializeModelsBridge(): Promise<void> {
  if (initializationPromise) {
    return initializationPromise
  }

  ensureSubscriptions()
  const version = lifecycleVersion
  const operation = Promise.all([
    window.localTextAssistant.models.getCatalogSnapshot(),
    window.localTextAssistant.models.getRuntimeSnapshot(),
  ]).then(([catalogSnapshot, runtimeSnapshot]) => {
    if (version !== lifecycleVersion) {
      return
    }

    const store = useModelsStore.getState()
    store.replaceCatalogSnapshot(latestCatalogSnapshot ?? catalogSnapshot)
    store.replaceRuntimeSnapshot(latestRuntimeSnapshot ?? runtimeSnapshot)

    void refreshCatalogAndRestoreAppliedModel(version)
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
  unsubscribeFromCatalog = null
  unsubscribeFromRuntime = null
  initializationPromise = null
  latestCatalogSnapshot = null
  latestRuntimeSnapshot = null
}
