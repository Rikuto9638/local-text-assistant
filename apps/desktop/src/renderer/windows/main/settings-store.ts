import { create } from 'zustand'

import { mockSettings } from './mock-data'

export type AppLanguage = 'en' | 'ja'

type SettingsState = {
  language: AppLanguage
  modelDirectory: string
  setLanguage: (language: AppLanguage) => void
  setModelDirectory: (modelDirectory: string) => void
}

export const useSettingsStore = create<SettingsState>((set) => ({
  language: 'en',
  modelDirectory: mockSettings.modelDirectory,
  setLanguage: (language) => set({ language }),
  setModelDirectory: (modelDirectory) => set({ modelDirectory }),
}))
