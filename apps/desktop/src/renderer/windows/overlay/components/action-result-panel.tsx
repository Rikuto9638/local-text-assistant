import { Copy, LoaderCircle, RotateCcw, X } from 'lucide-react'
import { Trans, useTranslation } from 'react-i18next'

import { Button } from '@renderer/components/ui/button'
import { ScrollArea } from '@renderer/components/ui/scroll-area'
import type { ResultSurfaceViewState } from '@shared/contracts/surface'

import { SurfaceFrame } from './surface-frame'

export function ActionResultPanel({ state }: { state: ResultSurfaceViewState }): React.JSX.Element {
  const { t } = useTranslation()
  const isProcessing = state.isGenerating || state.isApplying
  const command = (value: 'accept' | 'reject' | 'copy' | 'retry'): void => {
    if (state.isApplying || (state.isGenerating && value !== 'reject')) {
      return
    }
    void renderer.surface
      .handleResult({ surfaceId: state.surfaceId, command: value })
      .catch((error: unknown) => {
        console.error(`Could not ${value} the assistant result.`, error)
      })
  }
  const writable = state.behavior !== 'preview' && state.canApply
  const copyFallback = state.behavior !== 'preview' && !state.canApply
  const showComparison = state.behavior !== 'preview' && state.action !== 'draft'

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
            disabled={isProcessing || state.result.length === 0}
            onClick={() => command('copy')}
          >
            <Copy />
          </Button>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={t('overlay.result.retry')}
            disabled={isProcessing}
            onClick={() => command('retry')}
          >
            <RotateCcw />
          </Button>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={t('overlay.close')}
            disabled={state.isApplying}
            onClick={() => command('reject')}
          >
            <X />
          </Button>
        </div>
      </div>
      {showComparison ? (
        <section className="result-section">
          <span className="result-label">{t('overlay.result.before')}</span>
          <ScrollArea className="result-content" scrollbarKeepMounted={false}>
            <div className="result-content-text">{state.original}</div>
          </ScrollArea>
        </section>
      ) : null}
      <section className="result-section">
        {showComparison ? <span className="result-label">{t('overlay.result.after')}</span> : null}
        <ScrollArea className="result-content" scrollbarKeepMounted={false}>
          <div className="result-content-text">{state.result}</div>
        </ScrollArea>
      </section>
      {state.errorCode || copyFallback ? (
        <p className="result-error">
          {state.errorCode
            ? t(`overlay.errors.${state.errorCode}`, {
                defaultValue: t('overlay.errors.unknown'),
              })
            : null}
          {state.errorCode && copyFallback ? ' ' : null}
          {copyFallback ? t('overlay.result.applyUnavailable') : null}
        </p>
      ) : null}
      {state.longTextWarning ? (
        <p className="result-warning">
          <Trans i18nKey="overlay.result.longTextWarning" components={{ shortcut: <kbd /> }} />
        </p>
      ) : null}
      <div className="result-footer">
        <div className="result-shortcuts">
          {isProcessing ? (
            <LoaderCircle aria-hidden="true" className="result-operation-spinner" />
          ) : null}
          {!state.isGenerating ? (
            <span>
              <kbd>Tab</kbd>
              {t(writable ? 'overlay.result.accept' : 'overlay.result.copy')}
            </span>
          ) : null}
          <span>
            <kbd>Esc</kbd>
            {t('overlay.close')}
          </span>
        </div>
      </div>
    </SurfaceFrame>
  )
}
