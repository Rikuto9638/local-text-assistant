import { Check, Copy, LoaderCircle, RotateCcw, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'

import { Button } from '@renderer/components/ui/button'
import { ScrollArea } from '@renderer/components/ui/scroll-area'
import type { CompletionSurfaceViewState } from '@shared/contracts/surface'

import { BrowserExtensionIndicator } from './browser-extension-indicator'
import { SurfaceFrame } from './surface-frame'

export function CompletionPanel({
  state,
}: {
  state: CompletionSurfaceViewState
}): React.JSX.Element {
  const { t } = useTranslation()
  const [copied, setCopied] = useState(false)
  const isProcessing = state.isApplying
  useEffect(() => {
    if (!copied) {
      return
    }
    const timer = window.setTimeout(() => setCopied(false), 1500)
    return () => window.clearTimeout(timer)
  }, [copied])
  const command = async (value: 'copy' | 'retry' | 'reject'): Promise<void> => {
    if (isProcessing) {
      return
    }
    try {
      await renderer.surface.handleResult({ surfaceId: state.surfaceId, command: value })
      if (value === 'copy') {
        setCopied(true)
      }
    } catch (error) {
      console.error(`Could not ${value} the completion result.`, error)
    }
  }
  const CopyIcon = copied ? Check : Copy
  const showCopyFallback = !state.canApply && state.text.length > 0

  return (
    <SurfaceFrame surfaceId={state.surfaceId} className="result-surface completion-surface">
      <div className="surface-header">
        <div className="surface-title">
          <strong>{t('overlay.completion.title')}</strong>
          {state.contextHint === 'browser-extension' ? (
            <BrowserExtensionIndicator
              surfaceId={state.surfaceId}
              className="completion-context-source"
            />
          ) : null}
        </div>
        <div className="result-header-actions">
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={t(copied ? 'overlay.result.copied' : 'overlay.result.copy')}
            disabled={isProcessing}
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
            disabled={isProcessing}
            onClick={() => void command('reject')}
          >
            <X />
          </Button>
        </div>
      </div>
      <section className="result-section">
        <ScrollArea className="result-content" scrollbarKeepMounted={false}>
          <div className="result-content-text">{state.text}</div>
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
          <span>
            <kbd>Tab</kbd>
            {t(state.canApply ? 'overlay.completion.accept' : 'overlay.result.copy')}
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
