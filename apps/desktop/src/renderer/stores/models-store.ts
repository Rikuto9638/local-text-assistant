import { create } from 'zustand'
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

type ModelsStore = {
  catalogSnapshot: ModelCatalogSnapshot
  runtimeSnapshot: FoundryRuntimeSnapshot
  replaceCatalogSnapshot: (snapshot: ModelCatalogSnapshot) => void
  replaceRuntimeSnapshot: (snapshot: FoundryRuntimeSnapshot) => void
  refreshCatalog: () => Promise<ModelCatalogSnapshot>
  downloadModel: (target: ModelTarget) => Promise<void>
  loadModel: (target: ModelTarget) => Promise<void>
  unloadModel: () => Promise<void>
}

let refreshOperation: Promise<ModelCatalogSnapshot> | null = null

export const useModelsStore = create<ModelsStore>((set) => ({
  catalogSnapshot: initialCatalogSnapshot,
  runtimeSnapshot: initialRuntimeSnapshot,

  replaceCatalogSnapshot: (catalogSnapshot) => set({ catalogSnapshot }),
  replaceRuntimeSnapshot: (runtimeSnapshot) => set({ runtimeSnapshot }),

  refreshCatalog: () => {
    if (refreshOperation) {
      return refreshOperation
    }

    const operation = window.localTextAssistant.models.refreshCatalog().then((catalogSnapshot) => {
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
}))
