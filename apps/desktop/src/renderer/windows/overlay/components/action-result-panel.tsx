import { Copy, RotateCcw, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@renderer/components/ui/button'
import { ScrollArea } from '@renderer/components/ui/scroll-area'
import type { ResultSurfaceViewState } from '@shared/contracts/surface'

import { SurfaceFrame } from './surface-frame'

export function ActionResultPanel({ state }: { state: ResultSurfaceViewState }): React.JSX.Element {
  const { t } = useTranslation()
  const command = (value: 'accept' | 'reject' | 'copy' | 'retry'): void => {
    void renderer.surface
      .handleResult({ surfaceId: state.surfaceId, command: value })
      .catch((error: unknown) => {
        console.error(`Could not ${value} the assistant result.`, error)
      })
  }
  const writable = state.behavior !== 'preview' && state.canApply

  return (
    <SurfaceFrame surfaceId={state.surfaceId} className="result-surface">
      <div className="surface-header">
        <div className="surface-title">
          <strong>{t(`overlay.actions.${state.action}`)}</strong>
        </div>
        <div className="result-header-actions">
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={t('overlay.result.copy')}
            onClick={() => command('copy')}
          >
            <Copy />
          </Button>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={t('overlay.result.retry')}
            onClick={() => command('retry')}
          >
            <RotateCcw />
          </Button>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={t('overlay.close')}
            onClick={() => command('reject')}
          >
            <X />
          </Button>
        </div>
      </div>
      {state.behavior !== 'preview' ? (
        <section className="result-section">
          <span className="result-label">{t('overlay.result.before')}</span>
          <ScrollArea className="result-content" scrollbarKeepMounted={false}>
            <div className="result-content-text">{state.original}</div>
          </ScrollArea>
        </section>
      ) : null}
      <section className="result-section">
        <span className="result-label">{t('overlay.result.after')}</span>
        <ScrollArea className="result-content" scrollbarKeepMounted={false}>
          <div className="result-content-text">{state.result}</div>
        </ScrollArea>
      </section>
      {state.errorCode ? (
        <p className="result-error">
          {t(`overlay.errors.${state.errorCode}`, {
            defaultValue: t('overlay.errors.unknown'),
          })}
        </p>
      ) : null}
      {state.behavior !== 'preview' && !state.canApply ? (
        <p className="result-warning">{t('overlay.result.applyUnavailable')}</p>
      ) : null}
      <div className="result-footer">
        <div className="result-shortcuts">
          <span>
            <kbd>Tab</kbd>
            {t(writable ? 'overlay.result.accept' : 'overlay.result.copy')}
          </span>
          <span>
            <kbd>Esc</kbd>
            {t('overlay.close')}
          </span>
        </div>
      </div>
    </SurfaceFrame>
  )
}
