import '@renderer/assets/globals.css'
import './main.css'

import { StrictMode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { RouterProvider } from '@tanstack/react-router'

import { formatError } from '@renderer/lib/format-error'
import { disposeModelsBridge, initializeModelsBridge } from '@renderer/services/models-bridge'
import { disposeSettingsBridge, initializeSettingsBridge } from '@renderer/services/settings-bridge'
import {
  disposePlaygroundInferenceSubscriptions,
  initializePlaygroundInferenceSubscriptions,
} from '@renderer/stores/playground-store'
import { useSettingsStore } from '@renderer/stores/settings-store'
import type { AppLanguage } from '@shared/contracts/settings'
import { i18n, i18nReady } from './i18n'
import { router } from './router'

let unsubscribeFromLanguage: (() => void) | null = null
let desiredLanguage: AppLanguage | null = null
let languageSyncQueue: Promise<void> = Promise.resolve()
let languageSyncGeneration = 0

function getCommittedLanguage(): AppLanguage {
  const language = useSettingsStore.getState().committedSettings?.language
  if (!language) {
    throw new Error('Committed application language is unavailable.')
  }

  return language
}

async function applyDesiredLanguage(generation: number): Promise<void> {
  while (generation === languageSyncGeneration && desiredLanguage) {
    const targetLanguage = desiredLanguage

    if (i18n.language !== targetLanguage) {
      await i18n.changeLanguage(targetLanguage)
    }

    if (desiredLanguage === targetLanguage) {
      return
    }
  }
}

function requestLanguageSync(language: AppLanguage): Promise<void> {
  desiredLanguage = language
  const generation = languageSyncGeneration
  const operation = languageSyncQueue
    .catch(() => undefined)
    .then(() => applyDesiredLanguage(generation))

  languageSyncQueue = operation
  return operation
}

async function initializeLanguageSync(): Promise<void> {
  await i18nReady

  const initialLanguage = getCommittedLanguage()

  if (!unsubscribeFromLanguage) {
    let previousLanguage = initialLanguage

    unsubscribeFromLanguage = useSettingsStore.subscribe((state) => {
      const nextLanguage = state.committedSettings?.language
      if (!nextLanguage || nextLanguage === previousLanguage) {
        return
      }

      previousLanguage = nextLanguage
      void requestLanguageSync(nextLanguage).catch((error: unknown) => {
        console.error('Failed to apply the committed application language.', error)
      })
    })
  }

  await requestLanguageSync(initialLanguage)
}

function disposeLanguageSync(): void {
  languageSyncGeneration += 1
  desiredLanguage = null
  unsubscribeFromLanguage?.()
  unsubscribeFromLanguage = null
}

function StartupLoading(): React.JSX.Element {
  return (
    <main className="flex h-screen items-center justify-center bg-background text-sm text-muted-foreground">
      Loading application settings…
    </main>
  )
}

function StartupError({ message }: { message: string }): React.JSX.Element {
  return (
    <main className="flex h-screen items-center justify-center bg-background p-6 text-foreground">
      <div className="max-w-md space-y-4 text-center">
        <div className="space-y-1.5">
          <h1 className="text-lg font-semibold">Could not start the application</h1>
          <p className="text-sm leading-6 text-muted-foreground">{message}</p>
        </div>
        <button
          type="button"
          className="rounded-md border border-border bg-background px-3 py-2 text-sm font-medium shadow-sm hover:bg-muted"
          onClick={() => window.location.reload()}
        >
          Reload
        </button>
      </div>
    </main>
  )
}

function renderLoading(root: Root): void {
  root.render(
    <StrictMode>
      <StartupLoading />
    </StrictMode>,
  )
}

function renderApplication(root: Root): void {
  root.render(
    <StrictMode>
      <RouterProvider router={router} />
    </StrictMode>,
  )
}

function renderStartupError(root: Root, error: unknown): void {
  const message =
    useSettingsStore.getState().bootstrapError ??
    formatError(error, 'Failed to load application settings.')

  root.render(
    <StrictMode>
      <StartupError message={message} />
    </StrictMode>,
  )
}

const rootElement = document.getElementById('root')
if (!rootElement) {
  throw new Error('Root element was not found.')
}

const root = createRoot(rootElement)
renderLoading(root)

void (async () => {
  await initializeSettingsBridge()
  await initializeLanguageSync()
  await initializeModelsBridge()
  initializePlaygroundInferenceSubscriptions()
  renderApplication(root)
})().catch((error: unknown) => {
  renderStartupError(root, error)
})

const handleBeforeUnload = (): void => {
  disposeModelsBridge()
  disposePlaygroundInferenceSubscriptions()
  disposeLanguageSync()
  disposeSettingsBridge()
}

window.addEventListener('beforeunload', handleBeforeUnload)

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    window.removeEventListener('beforeunload', handleBeforeUnload)
    disposeModelsBridge()
    disposePlaygroundInferenceSubscriptions()
    disposeLanguageSync()
    disposeSettingsBridge()
  })
}
