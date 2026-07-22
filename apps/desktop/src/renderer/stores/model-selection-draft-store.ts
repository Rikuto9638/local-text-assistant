import { create } from 'zustand'

import type { ModelTarget } from '@shared/contracts/models'

type ModelSelectionDraftStore = {
  target: ModelTarget | null
  initialized: boolean
  initializeTarget: (target: ModelTarget | null) => void
  replaceTarget: (target: ModelTarget | null) => void
  resetDraft: () => void
}

function cloneTarget(target: ModelTarget | null): ModelTarget | null {
  return target ? { ...target } : null
}

export const useModelSelectionDraftStore = create<ModelSelectionDraftStore>((set, get) => ({
  target: null,
  initialized: false,

  initializeTarget: (target) => {
    if (get().initialized) {
      return
    }

    set({ target: cloneTarget(target), initialized: true })
  },

  replaceTarget: (target) => {
    set({ target: cloneTarget(target), initialized: true })
  },

  resetDraft: () => {
    set({ target: null, initialized: false })
  },
}))
