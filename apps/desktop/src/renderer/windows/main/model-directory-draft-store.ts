import { create } from 'zustand'

type ModelDirectoryDraftState = {
  modelDirectory: string
  initialized: boolean
  initializeModelDirectory: (modelDirectory: string) => void
  setModelDirectory: (modelDirectory: string) => void
  resetModelDirectory: (modelDirectory: string) => void
}

export const useModelDirectoryDraftStore = create<ModelDirectoryDraftState>((set, get) => ({
  modelDirectory: '',
  initialized: false,

  initializeModelDirectory: (modelDirectory) => {
    if (get().initialized) {
      return
    }

    set({ modelDirectory, initialized: true })
  },

  setModelDirectory: (modelDirectory) => {
    set({ modelDirectory, initialized: true })
  },

  resetModelDirectory: (modelDirectory) => {
    set({ modelDirectory, initialized: true })
  },
}))
