import { create } from 'zustand'

import { mockSettings } from './mock-data'

type ModelDirectoryDraftState = {
  modelDirectory: string
  setModelDirectory: (modelDirectory: string) => void
}

export const useModelDirectoryDraftStore = create<ModelDirectoryDraftState>((set) => ({
  modelDirectory: mockSettings.modelDirectory,
  setModelDirectory: (modelDirectory) => set({ modelDirectory }),
}))
