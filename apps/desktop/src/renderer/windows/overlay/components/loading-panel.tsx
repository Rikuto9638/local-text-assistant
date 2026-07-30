import { LoaderCircle, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@renderer/components/ui/button'
import type { ApplyingSurfaceViewState, LoadingSurfaceViewState } from '@shared/contracts/surface'

import { SurfaceFrame } from './surface-frame'

export function LoadingPanel({
  state,
}: {
  state: LoadingSurfaceViewState | ApplyingSurfaceViewState
}): React.JSX.Element {
  const { t } = useTranslation()
  const dismiss = (): void => {
    void renderer.surface.dismiss({ surfaceId: state.surfaceId }).catch((error: unknown) => {
      console.error(`Could not dismiss surface ${state.surfaceId}.`, error)
    })
  }

  return (
    <SurfaceFrame surfaceId={state.surfaceId} className="result-surface">
      <div className="surface-header">
        <div className="surface-title surface-title-loading">
          <LoaderCircle aria-hidden="true" />
          <strong>{t('overlay.loading.title')}</strong>
        </div>
        <Button variant="ghost" size="icon-xs" aria-label={t('overlay.close')} onClick={dismiss}>
          <X />
        </Button>
      </div>
      <p className="surface-loading">
        {t(state.kind === 'applying' ? 'overlay.loading.applying' : 'overlay.loading.description')}
      </p>
    </SurfaceFrame>
  )
}
