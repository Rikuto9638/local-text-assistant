import { useLayoutEffect, useRef, useState } from 'react'

import type { SurfaceViewState } from '@shared/contracts/surface'

import { i18n } from '../i18n'

export function useSurfaceState(): SurfaceViewState | null {
  const [state, setState] = useState<SurfaceViewState | null>(null)
  const stateVersion = useRef(0)

  useLayoutEffect(
    () =>
      renderer.surface.onStateChanged((nextState) => {
        const version = ++stateVersion.current
        if (!nextState) {
          setState(null)
          return
        }

        void i18n.changeLanguage(nextState.language).then(() => {
          if (stateVersion.current === version) {
            setState(nextState)
          }
        })
      }),
    [],
  )

  return state
}
