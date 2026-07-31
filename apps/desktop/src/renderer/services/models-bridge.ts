import { useModelsStore } from '@renderer/stores/models-store'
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

async function refreshCatalog(version: number): Promise<void> {
  try {
    await useModelsStore.getState().refreshCatalog()
  } catch (error) {
    if (version === lifecycleVersion) {
      console.error('Failed to refresh the model catalog.', error)
    }
  }
}

async function prepareExecutionProvidersAndRefreshCatalog(version: number): Promise<void> {
  const currentCatalog = useModelsStore.getState().catalogSnapshot
  useModelsStore.getState().replaceCatalogSnapshot({
    ...currentCatalog,
    status: 'refreshing',
    error: null,
  })

  try {
    await useModelsStore.getState().prepareExecutionProviders()
  } catch (error) {
    if (version === lifecycleVersion) {
      useModelsStore.getState().replaceCatalogSnapshot({
        ...useModelsStore.getState().catalogSnapshot,
        status: 'error',
        error: error instanceof Error ? error.message : String(error),
      })
    }
    console.error('Failed to prepare Foundry Local execution providers.', error)
    return
  }

  if (version !== lifecycleVersion) {
    return
  }

  await refreshCatalog(version)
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
