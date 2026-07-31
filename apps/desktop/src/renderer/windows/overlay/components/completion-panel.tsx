import { Copy, LoaderCircle, RotateCcw, X } from 'lucide-react'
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
  const isProcessing = state.isApplying
  const command = (value: 'copy' | 'retry' | 'reject'): void => {
    if (isProcessing) {
      return
    }
    void renderer.surface
      .handleResult({ surfaceId: state.surfaceId, command: value })
      .catch((error: unknown) => {
        console.error(`Could not ${value} the completion result.`, error)
      })
  }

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
            aria-label={t('overlay.result.copy')}
            disabled={isProcessing}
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
            disabled={isProcessing}
            onClick={() => command('reject')}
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
