import type { RendererApi } from '@shared/contracts/api'

declare global {
  const renderer: RendererApi

  interface Window {
    renderer: RendererApi
  }
}

export {}
