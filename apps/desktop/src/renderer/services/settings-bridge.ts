import type { PersistedSettings } from '@shared/contracts/settings'

import { formatError } from '@renderer/lib/format-error'
import { useSettingsStore } from '@renderer/stores/settings-store'

let initializationPromise: Promise<void> | null = null
let unsubscribeFromSettings: (() => void) | null = null
let latestSettings: PersistedSettings | null = null
let lifecycleVersion = 0

function ensureSettingsSubscription(): void {
  if (unsubscribeFromSettings) {
    return
  }

  unsubscribeFromSettings = window.localTextAssistant.settings.onChanged((settings) => {
    latestSettings = settings

    const store = useSettingsStore.getState()
    if (store.bootstrapStatus === 'ready') {
      store.replaceCommittedSettings(settings)
    }
  })
}

export function initializeSettingsBridge(): Promise<void> {
  if (initializationPromise) {
    return initializationPromise
  }

  ensureSettingsSubscription()
  useSettingsStore.getState().beginBootstrap()

  const version = lifecycleVersion
  const operation = window.localTextAssistant.app
    .bootstrap()
    .then(({ settings }) => {
      if (version !== lifecycleVersion) {
        return
      }

      useSettingsStore.getState().completeBootstrap(latestSettings ?? settings)
    })
    .catch((error: unknown) => {
      if (version === lifecycleVersion) {
        useSettingsStore
          .getState()
          .failBootstrap(formatError(error, 'Failed to load application settings.'))
      }
      throw error
    })

  initializationPromise = operation.catch((error: unknown) => {
    if (version === lifecycleVersion) {
      initializationPromise = null
    }
    throw error
  })

  return initializationPromise
}

export function disposeSettingsBridge(): void {
  lifecycleVersion += 1
  unsubscribeFromSettings?.()
  unsubscribeFromSettings = null
  initializationPromise = null
  latestSettings = null
}
