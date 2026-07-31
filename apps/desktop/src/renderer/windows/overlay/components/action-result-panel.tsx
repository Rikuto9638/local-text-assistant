import { Check, Copy, LoaderCircle, RotateCcw, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'

import { Button } from '@renderer/components/ui/button'
import { ScrollArea } from '@renderer/components/ui/scroll-area'
import type { ResultSurfaceViewState } from '@shared/contracts/surface'

import { SurfaceFrame } from './surface-frame'

function parameterSummary(state: ResultSurfaceViewState): string | null {
  switch (state.parameters.kind) {
    case 'translate':
      try {
        return (
          new Intl.DisplayNames([state.language], { type: 'language' }).of(
            state.parameters.targetLanguage,
          ) ?? state.parameters.targetLanguage
        )
      } catch {
        return state.parameters.targetLanguage
      }
    case 'ask':
      return state.parameters.question
    case 'draft':
      return state.parameters.instruction
    case 'none':
      return null
  }
}

export function ActionResultPanel({ state }: { state: ResultSurfaceViewState }): React.JSX.Element {
  const { t } = useTranslation()
  const [copied, setCopied] = useState(false)
  const isProcessing = state.isGenerating || state.isApplying
  useEffect(() => {
    if (!copied) {
      return
    }
    const timer = window.setTimeout(() => setCopied(false), 1500)
    return () => window.clearTimeout(timer)
  }, [copied])
  const command = async (value: 'accept' | 'reject' | 'copy' | 'retry'): Promise<void> => {
    if (state.isApplying || (state.isGenerating && value !== 'reject')) {
      return
    }
    try {
      await renderer.surface.handleResult({ surfaceId: state.surfaceId, command: value })
      if (value === 'copy') {
        setCopied(true)
      }
    } catch (error) {
      console.error(`Could not ${value} the assistant result.`, error)
    }
  }
  const writable = state.behavior !== 'preview' && state.canApply
  const copyFallback = state.behavior !== 'preview' && !state.canApply
  const showComparison = state.behavior === 'replaceSelection' || state.behavior === 'replaceInput'
  const showCopyFallback = copyFallback && state.result.length > 0
  const summary = parameterSummary(state)
  const CopyIcon = copied ? Check : Copy

  return (
    <SurfaceFrame surfaceId={state.surfaceId} className="result-surface">
      <div className="surface-header">
        <div className="surface-title">
          <div className="result-title-content">
            <strong>{t(`overlay.actions.${state.action}`)}</strong>
            {summary ? (
              <span className="result-parameter-summary" title={summary}>
                {summary}
              </span>
            ) : null}
          </div>
        </div>
        <div className="result-header-actions">
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={t(copied ? 'overlay.result.copied' : 'overlay.result.copy')}
            disabled={isProcessing || state.result.length === 0}
            onClick={() => void command('copy')}
          >
            <CopyIcon />
          </Button>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={t('overlay.result.retry')}
            disabled={isProcessing}
            onClick={() => void command('retry')}
          >
            <RotateCcw />
          </Button>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={t('overlay.close')}
            disabled={state.isApplying}
            onClick={() => void command('reject')}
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
        {showComparison || state.behavior === 'insertAtCaret' ? (
          <span className="result-label">
            {t(
              state.behavior === 'insertAtCaret'
                ? 'overlay.result.toInsert'
                : 'overlay.result.after',
            )}
          </span>
        ) : null}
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
      {showCopyFallback ? (
        <p className="result-notice">{t('overlay.result.applyUnavailable')}</p>
      ) : null}
      {state.longTextWarning ? (
        <p className="result-warning">
          <Trans i18nKey="overlay.result.longTextWarning" components={{ shortcut: <kbd /> }} />
        </p>
      ) : null}
      <div className="result-footer">
        {showCopyFallback ? (
          <Button
            className="result-copy-action"
            size="sm"
            disabled={isProcessing}
            onClick={() => void command('copy')}
          >
            <CopyIcon />
            {t(copied ? 'overlay.result.copied' : 'overlay.result.copy')}
          </Button>
        ) : null}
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
