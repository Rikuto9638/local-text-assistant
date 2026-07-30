import { useTranslation } from 'react-i18next'

import type { CompletionSurfaceViewState } from '@shared/contracts/surface'

import { SurfaceFrame } from './surface-frame'

export function CompletionPanel({
  state,
}: {
  state: CompletionSurfaceViewState
}): React.JSX.Element {
  const { t } = useTranslation()

  return (
    <SurfaceFrame surfaceId={state.surfaceId} className="completion-surface">
      <div className="completion-header">
        <strong>{t('overlay.completion.title')}</strong>
      </div>
      <div className="completion-content">{state.text}</div>
      <div className="completion-footer">
        <span>
          <kbd>Tab</kbd>
          {t('overlay.completion.accept')}
        </span>
        <span>
          <kbd>Esc</kbd>
          {t('overlay.completion.dismiss')}
        </span>
      </div>
    </SurfaceFrame>
  )
}
