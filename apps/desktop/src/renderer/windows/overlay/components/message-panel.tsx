import { CircleAlert, X } from 'lucide-react'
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

  return (
    <SurfaceFrame surfaceId={state.surfaceId} className="result-surface">
      <div className="surface-header">
        <div className="surface-title surface-title-error">
          <CircleAlert aria-hidden="true" />
          <strong>{t('overlay.error')}</strong>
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
    </SurfaceFrame>
  )
}
