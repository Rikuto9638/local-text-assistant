import { create } from 'zustand'

import { formatError } from '@renderer/lib/format-error'
import type {
  AppLanguage,
  AssistantFeature,
  ModelSelection,
  PersistedSettings,
} from '@shared/contracts/settings'

export type BootstrapStatus = 'idle' | 'loading' | 'ready' | 'error'
export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error'

export const settingOperationKeys = [
  'language',
  'assistant.enabled',
  'assistant.features.autocomplete',
  'assistant.features.selectedText',
  'assistant.features.clipboard',
  'assistant.features.formFilling',
  'models.selection',
  'models.storageDirectory',
] as const

export type SettingOperationKey = (typeof settingOperationKeys)[number]

export type SettingOperationState = {
  status: SaveStatus
  error: string | null
}

type SettingsStore = {
  committedSettings: PersistedSettings | null
  bootstrapStatus: BootstrapStatus
  bootstrapError: string | null
  operations: Record<SettingOperationKey, SettingOperationState>

  beginBootstrap: () => void
  completeBootstrap: (settings: PersistedSettings) => void
  failBootstrap: (error: string) => void
  replaceCommittedSettings: (settings: PersistedSettings) => void

  saveLanguage: (language: AppLanguage) => Promise<PersistedSettings>
  saveAssistantEnabled: (enabled: boolean) => Promise<PersistedSettings>
  saveFeatureEnabled: (
    feature: AssistantFeature,
    enabled: boolean,
  ) => Promise<PersistedSettings>
  saveModelSelection: (selection: ModelSelection) => Promise<PersistedSettings>
  saveModelStorageDirectory: (directory: string) => Promise<PersistedSettings>
}

const inFlightOperations = new Map<SettingOperationKey, Promise<PersistedSettings>>()

function createInitialOperations(): Record<SettingOperationKey, SettingOperationState> {
  return Object.fromEntries(
    settingOperationKeys.map((key) => [key, { status: 'idle', error: null }]),
  ) as Record<SettingOperationKey, SettingOperationState>
}

function featureOperationKey(feature: AssistantFeature): SettingOperationKey {
  return `assistant.features.${feature}`
}

export const useSettingsStore = create<SettingsStore>((set) => {
  const setOperation = (
    key: SettingOperationKey,
    operation: SettingOperationState,
  ): void => {
    set((state) => ({
      operations: {
        ...state.operations,
        [key]: operation,
      },
    }))
  }

  const runSave = (
    key: SettingOperationKey,
    request: () => Promise<PersistedSettings>,
  ): Promise<PersistedSettings> => {
    const existingOperation = inFlightOperations.get(key)
    if (existingOperation) {
      return existingOperation
    }

    setOperation(key, { status: 'saving', error: null })

    const operation: Promise<PersistedSettings> = Promise.resolve()
      .then(request)
      .then((settings) => {
        set((state) => ({
          committedSettings: settings,
          operations: {
            ...state.operations,
            [key]: { status: 'saved', error: null },
          },
        }))
        return settings
      })
      .catch((error: unknown) => {
        setOperation(key, {
          status: 'error',
          error: formatError(error, 'Failed to save the setting.'),
        })
        throw error
      })
      .finally(() => {
        if (inFlightOperations.get(key) === operation) {
          inFlightOperations.delete(key)
        }
      })

    inFlightOperations.set(key, operation)
    return operation
  }

  return {
    committedSettings: null,
    bootstrapStatus: 'idle',
    bootstrapError: null,
    operations: createInitialOperations(),

    beginBootstrap: () => {
      set({ bootstrapStatus: 'loading', bootstrapError: null })
    },

    completeBootstrap: (settings) => {
      set({
        committedSettings: settings,
        bootstrapStatus: 'ready',
        bootstrapError: null,
      })
    },

    failBootstrap: (error) => {
      set({ bootstrapStatus: 'error', bootstrapError: error })
    },

    replaceCommittedSettings: (settings) => {
      set({ committedSettings: settings })
    },

    saveLanguage: (language) =>
      runSave('language', () => window.localTextAssistant.settings.setLanguage(language)),

    saveAssistantEnabled: (enabled) =>
      runSave('assistant.enabled', () =>
        window.localTextAssistant.settings.setAssistantEnabled(enabled),
      ),

    saveFeatureEnabled: (feature, enabled) =>
      runSave(featureOperationKey(feature), () =>
        window.localTextAssistant.settings.setFeatureEnabled(feature, enabled),
      ),

    saveModelSelection: (selection) =>
      runSave('models.selection', () =>
        window.localTextAssistant.settings.setModelSelection(selection),
      ),

    saveModelStorageDirectory: (directory) =>
      runSave('models.storageDirectory', () =>
        window.localTextAssistant.settings.setModelStorageDirectory(directory),
      ),
  }
})
