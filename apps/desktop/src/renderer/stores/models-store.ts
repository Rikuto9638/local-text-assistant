import { create } from 'zustand'

import { formatError } from '@renderer/lib/format-error'
import { useSettingsStore } from '@renderer/stores/settings-store'
import type {
  FoundryRuntimeSnapshot,
  ModelCatalogSnapshot,
  ModelDownloadSnapshot,
  ModelTarget,
} from '@shared/contracts/models'

const initialCatalogSnapshot: ModelCatalogSnapshot = {
  status: 'idle',
  models: [],
  refreshedAt: null,
  error: null,
}

const initialRuntimeSnapshot: FoundryRuntimeSnapshot = {
  status: 'idle',
  operation: 'none',
  executionProviderStatus: 'idle',
  executionProviderName: null,
  executionProviderIndex: null,
  executionProviderTotal: null,
  executionProviderProgress: null,
  executionProviderError: null,
  appDataDirectory: '',
  loadedModelId: null,
  loadedVariantId: null,
  activeInferenceCount: 0,
  acceptingInference: true,
  error: null,
}

const initialDownloadSnapshot: ModelDownloadSnapshot = {
  status: 'idle',
  target: null,
  progress: null,
  error: null,
}

export type ModelCommandAction = 'apply' | 'download' | 'load' | 'unload' | 'remove'
export type ModelCommandStatus = 'idle' | 'running' | 'error'

export type ModelCommandState = {
  action: ModelCommandAction | null
  target: ModelTarget | null
  status: ModelCommandStatus
  error: string | null
}

type ModelsStore = {
  catalogSnapshot: ModelCatalogSnapshot
  runtimeSnapshot: FoundryRuntimeSnapshot
  downloadSnapshot: ModelDownloadSnapshot
  command: ModelCommandState
  replaceCatalogSnapshot: (snapshot: ModelCatalogSnapshot) => void
  replaceRuntimeSnapshot: (snapshot: FoundryRuntimeSnapshot) => void
  replaceDownloadSnapshot: (snapshot: ModelDownloadSnapshot) => void
  prepareExecutionProviders: () => Promise<void>
  refreshCatalog: () => Promise<ModelCatalogSnapshot>
  downloadModel: (target: ModelTarget) => Promise<void>
  loadModel: (target: ModelTarget) => Promise<void>
  unloadModel: () => Promise<void>
  removeModelFromCache: (target: ModelTarget) => Promise<void>
  applyModel: (target: ModelTarget) => Promise<void>
  downloadSelectedModel: (target: ModelTarget) => Promise<void>
  loadSelectedModel: (target: ModelTarget) => Promise<void>
  removeCachedModel: (target: ModelTarget) => Promise<void>
  unloadCurrentModel: () => Promise<void>
  cancelCurrentDownload: () => Promise<void>
  openAppDataDirectory: () => Promise<void>
  clearCommandError: () => void
}

let refreshOperation: Promise<ModelCatalogSnapshot> | null = null
let commandOperation: Promise<void> | null = null

function resolveCatalogTarget(snapshot: ModelCatalogSnapshot, target: ModelTarget): ModelTarget {
  const model = snapshot.models.find((candidate) => candidate.modelId === target.modelId)
  if (!model) {
    throw new Error(`Model '${target.modelId}' is not available in the current catalog.`)
  }

  const variant = target.variantId
    ? model.variants.find((candidate) => candidate.variantId === target.variantId)
    : (model.variants.find((candidate) => candidate.cached) ?? model.variants[0])

  if (!variant) {
    throw new Error(`Model '${target.modelId}' does not have an available variant.`)
  }

  return { modelId: model.modelId, variantId: variant.variantId }
}

function isRuntimeTarget(runtime: FoundryRuntimeSnapshot, target: ModelTarget): boolean {
  return runtime.loadedModelId === target.modelId && runtime.loadedVariantId === target.variantId
}

function isCancelledDownload(snapshot: ModelDownloadSnapshot, target: ModelTarget): boolean {
  return (
    snapshot.status === 'cancelled' &&
    snapshot.target?.modelId === target.modelId &&
    snapshot.target.variantId === target.variantId
  )
}

export const useModelsStore = create<ModelsStore>((set, get) => {
  const runCommand = (
    action: ModelCommandAction,
    target: ModelTarget | null,
    request: () => Promise<void>,
  ): Promise<void> => {
    if (commandOperation) {
      return commandOperation
    }

    set({ command: { action, target, status: 'running', error: null } })

    const operation = Promise.resolve()
      .then(request)
      .then(() => {
        set({ command: { action: null, target: null, status: 'idle', error: null } })
      })
      .catch((error: unknown) => {
        set({
          command: {
            action,
            target,
            status: 'error',
            error: formatError(error, 'The model operation failed.'),
          },
        })
        throw error
      })
      .finally(() => {
        if (commandOperation === operation) {
          commandOperation = null
        }
      })

    commandOperation = operation
    return operation
  }

  return {
    catalogSnapshot: initialCatalogSnapshot,
    runtimeSnapshot: initialRuntimeSnapshot,
    downloadSnapshot: initialDownloadSnapshot,
    command: { action: null, target: null, status: 'idle', error: null },

    replaceCatalogSnapshot: (catalogSnapshot) => set({ catalogSnapshot }),
    replaceRuntimeSnapshot: (runtimeSnapshot) => set({ runtimeSnapshot }),
    replaceDownloadSnapshot: (downloadSnapshot) => set({ downloadSnapshot }),

    prepareExecutionProviders: () => renderer.models.prepareExecutionProviders(),

    refreshCatalog: () => {
      if (refreshOperation) {
        return refreshOperation
      }

      const operation = renderer.models.refreshCatalog().then((catalogSnapshot) => {
        set({ catalogSnapshot })
        return catalogSnapshot
      })
      const wrappedOperation = operation.finally(() => {
        refreshOperation = null
      })
      refreshOperation = wrappedOperation
      return wrappedOperation
    },

    downloadModel: async (target) => {
      await renderer.models.downloadModel(target)
      const downloadSnapshot = await renderer.models.getDownloadSnapshot()
      set({ downloadSnapshot })
    },

    loadModel: async (target) => {
      await renderer.models.loadModel(target)
    },

    unloadModel: async () => {
      await renderer.models.unloadModel()
    },

    removeModelFromCache: async (target) => {
      await renderer.models.removeCachedModel(target)
    },

    applyModel: (target) =>
      runCommand('apply', target, async () => {
        const resolvedTarget = resolveCatalogTarget(get().catalogSnapshot, target)
        const model = get().catalogSnapshot.models.find(
          (candidate) => candidate.modelId === resolvedTarget.modelId,
        )
        const variant = model?.variants.find(
          (candidate) => candidate.variantId === resolvedTarget.variantId,
        )

        if (!variant) {
          throw new Error('The selected model variant is unavailable.')
        }

        if (!variant.cached) {
          await get().downloadModel(resolvedTarget)
          if (isCancelledDownload(get().downloadSnapshot, resolvedTarget)) {
            return
          }
        }

        const runtimeBeforeLoad = get().runtimeSnapshot
        if (
          runtimeBeforeLoad.loadedModelId &&
          !isRuntimeTarget(runtimeBeforeLoad, resolvedTarget)
        ) {
          await get().unloadModel()
        }

        if (!isRuntimeTarget(get().runtimeSnapshot, resolvedTarget)) {
          await get().loadModel(resolvedTarget)
        }

        await useSettingsStore.getState().saveModelSelection(resolvedTarget)
      }),

    downloadSelectedModel: (target) =>
      runCommand('download', target, () =>
        get().downloadModel(resolveCatalogTarget(get().catalogSnapshot, target)),
      ),

    loadSelectedModel: (target) =>
      runCommand('load', target, async () => {
        const resolvedTarget = resolveCatalogTarget(get().catalogSnapshot, target)
        const runtime = get().runtimeSnapshot
        if (runtime.loadedModelId && !isRuntimeTarget(runtime, resolvedTarget)) {
          await get().unloadModel()
        }
        if (!isRuntimeTarget(get().runtimeSnapshot, resolvedTarget)) {
          await get().loadModel(resolvedTarget)
        }
      }),

    removeCachedModel: (target) =>
      runCommand('remove', target, () =>
        get().removeModelFromCache(resolveCatalogTarget(get().catalogSnapshot, target)),
      ),

    unloadCurrentModel: () => {
      const runtime = get().runtimeSnapshot
      const target = runtime.loadedModelId
        ? { modelId: runtime.loadedModelId, variantId: runtime.loadedVariantId }
        : null
      return runCommand('unload', target, () => get().unloadModel())
    },

    cancelCurrentDownload: async () => {
      await renderer.models.cancelDownload()
    },

    openAppDataDirectory: async () => {
      await renderer.models.openAppDataDirectory()
    },

    clearCommandError: () => {
      if (get().command.status === 'error') {
        set({ command: { action: null, target: null, status: 'idle', error: null } })
      }
    },
  }
})
