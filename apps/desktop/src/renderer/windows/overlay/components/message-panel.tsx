import { CircleAlert, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@renderer/components/ui/button'
import type { ErrorSurfaceViewState, ResultSurfaceViewState } from '@shared/contracts/surface'

import { SurfaceFrame } from './surface-frame'

type MessagePanelState = ResultSurfaceViewState | ErrorSurfaceViewState

export function MessagePanel({ state }: { state: MessagePanelState }): React.JSX.Element {
  const { t } = useTranslation()
  const dismiss = (): void => {
    void renderer.surface.dismiss({ surfaceId: state.surfaceId }).catch((error: unknown) => {
      console.error(`Could not dismiss surface ${state.surfaceId}.`, error)
    })
  }

  return (
    <SurfaceFrame surfaceId={state.surfaceId} className="result-surface">
      <div className="surface-header">
        <div
          className={state.kind === 'error' ? 'surface-title surface-title-error' : 'surface-title'}
        >
          {state.kind === 'error' ? <CircleAlert aria-hidden="true" /> : null}
          <strong>
            {state.kind === 'result' ? t(`overlay.actions.${state.action}`) : t('overlay.error')}
          </strong>
        </div>
        <Button variant="ghost" size="icon-xs" aria-label={t('overlay.close')} onClick={dismiss}>
          <X />
        </Button>
      </div>
      {state.kind === 'result' ? (
        <p className="surface-result">{state.result}</p>
      ) : (
        <p className="surface-error">
          {t(`overlay.errors.${state.errorCode}`, {
            defaultValue: t('overlay.errors.unknown'),
          })}
        </p>
      )}
    </SurfaceFrame>
  )
}
