import '@renderer/assets/globals.css'
import './main.css'
import './i18n'

import { StrictMode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { RouterProvider } from '@tanstack/react-router'

import {
  disposeSettingsBridge,
  initializeSettingsBridge,
} from '@renderer/services/settings-bridge'
import { useSettingsStore } from '@renderer/stores/settings-store'
import { router } from './router'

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

function renderStartupError(root: Root): void {
  const message =
    useSettingsStore.getState().bootstrapError ?? 'Failed to load application settings.'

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

void initializeSettingsBridge().then(
  () => renderApplication(root),
  () => renderStartupError(root),
)

const handleBeforeUnload = (): void => {
  disposeSettingsBridge()
}

window.addEventListener('beforeunload', handleBeforeUnload)

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    window.removeEventListener('beforeunload', handleBeforeUnload)
    disposeSettingsBridge()
  })
}
