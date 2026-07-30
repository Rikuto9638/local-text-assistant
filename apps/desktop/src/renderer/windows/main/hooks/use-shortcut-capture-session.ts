import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { formatError } from '@renderer/lib/format-error'

export function useShortcutCaptureSession(): {
  begin(): Promise<boolean>
  end(): void
} {
  const { t } = useTranslation()
  const active = useRef(false)
  const requested = useRef(false)
  const requestGeneration = useRef(0)
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      requested.current = false
      if (active.current) {
        active.current = false
        void window.renderer.assistant
          .setShortcutCaptureActive(false)
          .catch((error) =>
            console.error('Could not restore the assistant activation shortcut.', error),
          )
      }
    }
  }, [])

  const begin = async (): Promise<boolean> => {
    const generation = ++requestGeneration.current
    requested.current = true
    try {
      if (!active.current) {
        await window.renderer.assistant.setShortcutCaptureActive(true)
        if (!mounted.current || generation !== requestGeneration.current) {
          if (!mounted.current || !requested.current) {
            await window.renderer.assistant.setShortcutCaptureActive(false)
          }
          return false
        }
        active.current = true
      }
      return true
    } catch (error) {
      if (generation === requestGeneration.current) {
        requested.current = false
        void window.renderer.assistant
          .setShortcutCaptureActive(false)
          .catch((restoreError) =>
            console.error('Could not restore the assistant activation shortcut.', restoreError),
          )
        toast.error(formatError(error, t('shortcuts.captureUnavailable')))
      }
      return false
    }
  }

  const end = (): void => {
    requestGeneration.current += 1
    requested.current = false
    if (active.current) {
      active.current = false
      void window.renderer.assistant
        .setShortcutCaptureActive(false)
        .catch((error) => toast.error(formatError(error, t('shortcuts.captureRestoreFailed'))))
    }
  }

  return { begin, end }
}
