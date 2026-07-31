import '@renderer/assets/globals.css'
import './overlay.css'

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { TooltipProvider } from '@renderer/components/ui/tooltip'
import App from './App'
import { i18nReady } from './i18n'

async function render(): Promise<void> {
  await i18nReady

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <TooltipProvider delay={350}>
        <App />
      </TooltipProvider>
    </StrictMode>,
  )
}

void render()
