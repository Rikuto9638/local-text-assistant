import { ArrowLeft, CircleAlert, RotateCcw, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@renderer/components/ui/button'
import type { ErrorSurfaceViewState } from '@shared/contracts/surface'

import { SurfaceFrame } from './surface-frame'

export function MessagePanel({ state }: { state: ErrorSurfaceViewState }): React.JSX.Element {
  const { t } = useTranslation()
  const dismiss = (): void => {
    void renderer.surface.dismiss({ surfaceId: state.surfaceId }).catch((error: unknown) => {
      console.error(`Could not dismiss surface ${state.surfaceId}.`, error)
    })
  }
  const retry = (): void => {
    void renderer.surface
      .handleResult({ surfaceId: state.surfaceId, command: 'retry' })
      .catch((error: unknown) => {
        console.error('Could not retry the assistant action.', error)
      })
  }
  const back = (): void => {
    void renderer.surface.back({ surfaceId: state.surfaceId }).catch((error: unknown) => {
      console.error('Could not return from the assistant error.', error)
    })
  }

  return (
    <SurfaceFrame surfaceId={state.surfaceId} className="result-surface">
      <div className="surface-header">
        <div className="surface-title surface-title-error">
          <CircleAlert aria-hidden="true" />
          <div className="result-title-content">
            <strong>{t('overlay.error')}</strong>
            {state.action ? <span>{t(`overlay.actions.${state.action}`)}</span> : null}
          </div>
        </div>
        <Button variant="ghost" size="icon-xs" aria-label={t('overlay.close')} onClick={dismiss}>
          <X />
        </Button>
      </div>
      <p className="surface-error">
        {t(`overlay.errors.${state.errorCode}`, {
          defaultValue: t('overlay.errors.unknown'),
        })}
      </p>
      {state.canRetry || state.canGoBack ? (
        <div className="message-actions">
          {state.canGoBack ? (
            <Button variant="outline" size="sm" onClick={back}>
              <ArrowLeft />
              {t('overlay.back')}
            </Button>
          ) : null}
          {state.canRetry ? (
            <Button size="sm" onClick={retry}>
              <RotateCcw />
              {t('overlay.result.retry')}
            </Button>
          ) : null}
        </div>
      ) : null}
    </SurfaceFrame>
  )
}
