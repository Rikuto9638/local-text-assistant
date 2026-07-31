import { create } from 'zustand'
import { toast } from 'sonner'

import { formatError } from '@renderer/lib/format-error'
import type {
  AppLanguage,
  AssistantFeature,
  ContextCaptureLimits,
  InferenceParameters,
  ModelSelection,
  PersistedSettings,
  ShortcutSettingsPatch,
  UserProfile,
} from '@shared/contracts/settings'

export type BootstrapStatus = 'idle' | 'loading' | 'ready' | 'error'
export type SaveStatus = 'idle' | 'saving' | 'error'

export const settingOperationKeys = [
  'language',
  'profile',
  'assistant.enabled',
  'assistant.features.readingAssistance',
  'assistant.features.writingAssistance',
  'assistant.features.autocomplete',
  'assistant.features.clipboard',
  'assistant.features.formFilling',
  'assistant.autocomplete.delayMs',
  'assistant.writing.longTextWarningLimit',
  'assistant.contextCapture',
  'models.selection',
  'models.cacheDirectory',
  'shortcuts.batch',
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
  clearOperationError: (key: SettingOperationKey) => void

  saveLanguage: (language: AppLanguage) => Promise<PersistedSettings>
  saveSidebarOpen: (open: boolean) => Promise<void>
  saveProfile: (profile: UserProfile) => Promise<PersistedSettings>
  saveAssistantEnabled: (enabled: boolean) => Promise<PersistedSettings>
  saveFeatureEnabled: (feature: AssistantFeature, enabled: boolean) => Promise<PersistedSettings>
  saveAutocompleteDelay: (delayMs: number) => Promise<PersistedSettings>
  saveLongTextWarningLimit: (limit: number | null) => Promise<PersistedSettings>
  saveContextCaptureLimits: (limits: ContextCaptureLimits) => Promise<PersistedSettings>
  saveModelSelection: (selection: ModelSelection) => Promise<PersistedSettings>
  saveVariantInferenceParameters: (
    modelId: string,
    variantId: string,
    parameters: Partial<InferenceParameters>,
  ) => Promise<PersistedSettings>
  saveModelCacheDirectory: (
    directory: string | null,
    moveExistingCache: boolean,
  ) => Promise<PersistedSettings>
  saveShortcuts: (shortcuts: ShortcutSettingsPatch) => Promise<PersistedSettings>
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
  const setOperation = (key: SettingOperationKey, operation: SettingOperationState): void => {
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
            [key]: { status: 'idle', error: null },
          },
        }))
        return settings
      })
      .catch((error: unknown) => {
        const message = formatError(error, 'Failed to save the setting.')
        setOperation(key, {
          status: 'error',
          error: message,
        })
        toast.error(message)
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

    clearOperationError: (key) => {
      setOperation(key, { status: 'idle', error: null })
    },

    saveLanguage: (language) =>
      runSave('language', () => renderer.settings.updateSettings({ language })),

    saveSidebarOpen: async (open) => {
      try {
        await renderer.settings.updateSettings({ ui: { sidebarOpen: open } })
      } catch (error) {
        const message = formatError(error, 'Failed to save the sidebar state.')
        toast.error(message)
        throw error
      }
    },

    saveProfile: (profile) =>
      runSave('profile', () => renderer.settings.updateSettings({ profile })),

    saveAssistantEnabled: (enabled) =>
      runSave('assistant.enabled', () =>
        renderer.settings.updateSettings({ assistant: { enabled } }),
      ),

    saveFeatureEnabled: (feature, enabled) =>
      runSave(featureOperationKey(feature), () =>
        renderer.settings.updateSettings({
          assistant: {
            features: { [feature]: enabled },
          },
        }),
      ),

    saveAutocompleteDelay: (delayMs) =>
      runSave('assistant.autocomplete.delayMs', () =>
        renderer.settings.updateSettings({
          assistant: {
            autocomplete: { delayMs },
          },
        }),
      ),

    saveLongTextWarningLimit: (longTextWarningLimit) =>
      runSave('assistant.writing.longTextWarningLimit', () =>
        renderer.settings.updateSettings({
          assistant: {
            writing: { longTextWarningLimit },
          },
        }),
      ),

    saveContextCaptureLimits: (limits) =>
      runSave('assistant.contextCapture', () =>
        renderer.settings.updateSettings({
          assistant: {
            contextCapture: limits,
          },
        }),
      ),

    saveModelSelection: (selection) =>
      runSave('models.selection', () => renderer.settings.setModelSelection(selection)),

    saveVariantInferenceParameters: (modelId, variantId, parameters) =>
      renderer.settings
        .setVariantInferenceParameters(modelId, variantId, parameters)
        .then((settings) => {
          set({ committedSettings: settings })
          return settings
        })
        .catch((error: unknown) => {
          const message = formatError(error, 'Failed to save the inference parameter.')
          toast.error(message)
          throw error
        }),

    saveModelCacheDirectory: (directory, moveExistingCache) =>
      runSave('models.cacheDirectory', () =>
        renderer.settings.setModelCacheDirectory(directory, moveExistingCache),
      ),

    saveShortcuts: (shortcuts) =>
      runSave('shortcuts.batch', () => renderer.settings.setShortcuts(shortcuts)),
  }
})
