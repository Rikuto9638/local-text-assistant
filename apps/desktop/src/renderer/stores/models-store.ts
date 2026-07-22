import { create } from 'zustand'

import { formatError } from '@renderer/lib/format-error'
import { useSettingsStore } from '@renderer/stores/settings-store'
import type {
  FoundryRuntimeSnapshot,
  ModelCatalogSnapshot,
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
  storageDirectory: '',
  loadedModelId: null,
  loadedVariantId: null,
  activeInferenceCount: 0,
  acceptingInference: true,
  error: null,
}

export type ModelCommandAction = 'apply' | 'unload'
export type ModelCommandStatus = 'idle' | 'running' | 'error'

export type ModelCommandState = {
  action: ModelCommandAction | null
  status: ModelCommandStatus
  error: string | null
}

type ModelsStore = {
  catalogSnapshot: ModelCatalogSnapshot
  runtimeSnapshot: FoundryRuntimeSnapshot
  command: ModelCommandState
  replaceCatalogSnapshot: (snapshot: ModelCatalogSnapshot) => void
  replaceRuntimeSnapshot: (snapshot: FoundryRuntimeSnapshot) => void
  refreshCatalog: () => Promise<ModelCatalogSnapshot>
  downloadModel: (target: ModelTarget) => Promise<void>
  loadModel: (target: ModelTarget) => Promise<void>
  unloadModel: () => Promise<void>
  applyModel: (target: ModelTarget) => Promise<void>
  unloadCurrentModel: () => Promise<void>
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

export const useModelsStore = create<ModelsStore>((set, get) => {
  const runCommand = (
    action: ModelCommandAction,
    request: () => Promise<void>,
  ): Promise<void> => {
    if (commandOperation) {
      return commandOperation
    }

    set({ command: { action, status: 'running', error: null } })

    const operation = Promise.resolve()
      .then(request)
      .then(() => {
        set({ command: { action: null, status: 'idle', error: null } })
      })
      .catch((error: unknown) => {
        set({
          command: {
            action,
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
    command: { action: null, status: 'idle', error: null },

    replaceCatalogSnapshot: (catalogSnapshot) => set({ catalogSnapshot }),
    replaceRuntimeSnapshot: (runtimeSnapshot) => set({ runtimeSnapshot }),

    refreshCatalog: () => {
      if (refreshOperation) {
        return refreshOperation
      }

      const operation = window.localTextAssistant.models
        .refreshCatalog()
        .then((catalogSnapshot) => {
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
      await window.localTextAssistant.models.downloadModel(target)
    },

    loadModel: async (target) => {
      await window.localTextAssistant.models.loadModel(target)
    },

    unloadModel: async () => {
      await window.localTextAssistant.models.unloadModel()
    },

    applyModel: (target) =>
      runCommand('apply', async () => {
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
        }

        const runtimeBeforeLoad = get().runtimeSnapshot
        if (runtimeBeforeLoad.loadedModelId && !isRuntimeTarget(runtimeBeforeLoad, resolvedTarget)) {
          await get().unloadModel()
        }

        if (!isRuntimeTarget(get().runtimeSnapshot, resolvedTarget)) {
          await get().loadModel(resolvedTarget)
        }

        await useSettingsStore.getState().saveModelSelection(resolvedTarget)
      }),

    unloadCurrentModel: () => runCommand('unload', () => get().unloadModel()),

    clearCommandError: () => {
      if (get().command.status === 'error') {
        set({ command: { action: null, status: 'idle', error: null } })
      }
    },
  }
})
