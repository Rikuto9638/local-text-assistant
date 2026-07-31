import { ArrowLeft, LoaderCircle, Send } from 'lucide-react'
import { useCallback, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@renderer/components/ui/button'
import { Textarea } from '@renderer/components/ui/textarea'
import type { ParametersSurfaceViewState } from '@shared/contracts/surface'

import { SurfaceFrame } from './surface-frame'

const translationLanguageCodes = [
  'en',
  'ja',
  'zh-Hans',
  'zh-Hant',
  'ko',
  'es',
  'fr',
  'de',
  'it',
  'pt',
  'ru',
  'ar',
  'hi',
  'th',
  'vi',
  'id',
] as const

export function ActionParameterPanel({
  state,
}: {
  state: ParametersSurfaceViewState
}): React.JSX.Element {
  const { t } = useTranslation()
  const [value, setValue] = useState(state.initialValue)
  const [pending, setPending] = useState(false)
  const languageRef = useRef<HTMLSelectElement>(null)
  const textRef = useRef<HTMLTextAreaElement>(null)
  const focusInput = useCallback(() => {
    if (state.action === 'translate') {
      languageRef.current?.focus()
    } else {
      textRef.current?.focus()
    }
  }, [state.action])
  const languageNames = new Intl.DisplayNames([state.language], { type: 'language' })
  const submit = (): void => {
    if (pending) {
      return
    }
    const trimmed = value.trim()
    if (!trimmed) {
      return
    }
    const parameters =
      state.action === 'translate'
        ? ({ kind: 'translate', targetLanguage: trimmed } as const)
        : state.action === 'ask'
          ? ({ kind: 'ask', question: trimmed } as const)
          : ({ kind: 'draft', instruction: trimmed } as const)
    setPending(true)
    void renderer.surface
      .submitActionParameters({ surfaceId: state.surfaceId, parameters })
      .catch((error: unknown) => {
        console.error('Could not submit assistant action parameters.', error)
        setPending(false)
      })
  }
  const back = (): void => {
    if (pending) {
      return
    }
    void renderer.surface.back({ surfaceId: state.surfaceId }).catch((error: unknown) => {
      console.error('Could not return to the assistant action menu.', error)
    })
  }
  const handleKeyDown = (
    event: React.KeyboardEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>,
  ): void => {
    if (event.nativeEvent.isComposing) {
      return
    }
    if (event.key === 'Escape') {
      event.preventDefault()
      back()
      return
    }
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      submit()
    }
  }

  return (
    <SurfaceFrame surfaceId={state.surfaceId} className="parameter-surface" onRendered={focusInput}>
      <div className="surface-header">
        <div className="surface-title">
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={t('overlay.back')}
            disabled={pending}
            onClick={back}
          >
            <ArrowLeft />
          </Button>
          <strong>{t(`overlay.parameters.${state.parameterKind}.title`)}</strong>
        </div>
      </div>
      {state.action === 'translate' ? (
        <select
          ref={languageRef}
          className="translate-language-select"
          value={value}
          disabled={pending}
          aria-label={t('overlay.parameters.targetLanguage.title')}
          onChange={(event) => setValue(event.currentTarget.value)}
          onKeyDown={handleKeyDown}
        >
          <option value="" disabled>
            {t('overlay.parameters.targetLanguage.placeholder')}
          </option>
          {translationLanguageCodes.map((languageCode) => (
            <option key={languageCode} value={languageCode}>
              {languageNames.of(languageCode) ?? languageCode}
            </option>
          ))}
        </select>
      ) : (
        <Textarea
          ref={textRef}
          value={value}
          disabled={pending}
          placeholder={t(`overlay.parameters.${state.parameterKind}.placeholder`)}
          onChange={(event) => setValue(event.currentTarget.value)}
          onKeyDown={handleKeyDown}
        />
      )}
      <div className="parameter-footer">
        <span>
          {t(
            state.action === 'translate'
              ? 'overlay.parameters.submitSingleLineHint'
              : 'overlay.parameters.submitHint',
          )}
        </span>
        <Button size="sm" disabled={pending || !value.trim()} onClick={submit}>
          {pending ? <LoaderCircle className="parameter-submit-spinner" /> : <Send />}
          {t('overlay.parameters.submit')}
        </Button>
      </div>
    </SurfaceFrame>
  )
}
