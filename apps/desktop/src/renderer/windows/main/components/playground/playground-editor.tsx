import { LoaderCircle, Send } from 'lucide-react'
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type KeyboardEvent,
} from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@renderer/components/ui/button'
import { Input } from '@renderer/components/ui/input'
import { Textarea } from '@renderer/components/ui/textarea'
import { cn } from '@renderer/lib/utils'
import { usePlaygroundStore } from '@renderer/stores/playground-store'
import type { SelectedTextActionKind } from '@shared/contracts/inference'

type PlaygroundEditorProps = {
  disabled: boolean
  autocompleteAvailable: boolean
  selectedTextAvailable: boolean
}

type TextSelection = {
  start: number
  end: number
}

type FloatingPosition = {
  left: number
  top: number
  above: boolean
}

const actionKinds: SelectedTextActionKind[] = [
  'makeShorter',
  'makeLonger',
  'toneCasual',
  'toneProfessional',
]

export function PlaygroundEditor({
  disabled,
  autocompleteAvailable,
  selectedTextAvailable,
}: PlaygroundEditorProps): React.JSX.Element {
  const { t } = useTranslation()
  const text = usePlaygroundStore((state) => state.text)
  const autoCompleteEnabled = usePlaygroundStore((state) => state.autoCompleteEnabled)
  const autoCompleteDelayMs = usePlaygroundStore((state) => state.autoCompleteDelayMs)
  const suggestion = usePlaygroundStore((state) => state.suggestion)
  const action = usePlaygroundStore((state) => state.action)
  const setText = usePlaygroundStore((state) => state.setText)
  const startAutocomplete = usePlaygroundStore((state) => state.startAutocomplete)
  const cancelSuggestion = usePlaygroundStore((state) => state.cancelSuggestion)
  const startAction = usePlaygroundStore((state) => state.startAction)
  const cancelAction = usePlaygroundStore((state) => state.cancelAction)
  const clearAction = usePlaygroundStore((state) => state.clearAction)

  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const mirrorRef = useRef<HTMLDivElement>(null)
  const editorRef = useRef<HTMLDivElement>(null)
  const selectionSpanRef = useRef<HTMLSpanElement>(null)
  const composingRef = useRef(false)

  const [selection, setSelection] = useState<TextSelection>({ start: 0, end: 0 })
  const [isFocused, setIsFocused] = useState(false)
  const [isComposing, setIsComposing] = useState(false)
  const [customOpen, setCustomOpen] = useState(false)
  const [customInstruction, setCustomInstruction] = useState('')
  const [floatingPosition, setFloatingPosition] = useState<FloatingPosition | null>(null)

  const toolbarVisible =
    !disabled && selectedTextAvailable && !action && selection.start < selection.end
  const highlightedSelection = action?.selection ?? (toolbarVisible ? selection : null)

  const updateFloatingPosition = useCallback((): void => {
    const editor = editorRef.current
    const selectedText = selectionSpanRef.current
    if (!editor || !selectedText || !highlightedSelection) {
      setFloatingPosition(null)
      return
    }

    const editorBounds = editor.getBoundingClientRect()
    const selectionBounds = selectedText.getBoundingClientRect()
    const relativeTop = selectionBounds.top - editorBounds.top
    const relativeBottom = selectionBounds.bottom - editorBounds.top
    const left = Math.max(
      16,
      Math.min(
        editorBounds.width - 16,
        selectionBounds.left - editorBounds.left + selectionBounds.width / 2,
      ),
    )
    const above = relativeTop >= 56

    setFloatingPosition({
      left,
      top: above ? relativeTop - 8 : relativeBottom + 8,
      above,
    })
  }, [highlightedSelection])

  useLayoutEffect(() => {
    updateFloatingPosition()
  }, [action?.requestId, customOpen, text, updateFloatingPosition])

  useEffect(() => {
    if (disabled || !autocompleteAvailable || !autoCompleteEnabled) {
      cancelSuggestion()
    }
  }, [autoCompleteEnabled, autocompleteAvailable, cancelSuggestion, disabled])

  useEffect(() => () => cancelSuggestion(), [cancelSuggestion])

  useEffect(() => {
    if (
      disabled ||
      !autocompleteAvailable ||
      !autoCompleteEnabled ||
      !isFocused ||
      isComposing ||
      selection.start !== selection.end ||
      selection.start !== text.length
    ) {
      return
    }

    const textBefore = text.slice(0, selection.start)
    if (!textBefore) {
      return
    }

    const timer = window.setTimeout(() => {
      startAutocomplete(textBefore.slice(-2000), '')
    }, autoCompleteDelayMs)

    return () => window.clearTimeout(timer)
  }, [
    autoCompleteDelayMs,
    autoCompleteEnabled,
    autocompleteAvailable,
    disabled,
    isComposing,
    isFocused,
    selection.end,
    selection.start,
    startAutocomplete,
    text,
  ])

  const syncSelection = (target: HTMLTextAreaElement): void => {
    cancelSuggestion()
    setSelection({ start: target.selectionStart, end: target.selectionEnd })
    setCustomOpen(false)
  }

  const focusSelection = (range: TextSelection): void => {
    window.requestAnimationFrame(() => {
      const textarea = textareaRef.current
      if (!textarea) {
        return
      }
      textarea.focus()
      textarea.setSelectionRange(range.start, range.end)
      setSelection(range)
    })
  }

  const runAction = (
    kind: SelectedTextActionKind,
    instruction: string | null,
    range: TextSelection = selection,
  ): void => {
    cancelSuggestion()
    setCustomOpen(false)
    startAction({
      kind,
      instruction,
      selection: range,
      selectedText: text.slice(range.start, range.end),
      contextBefore: text.slice(Math.max(0, range.start - 1000), range.start),
      contextAfter: text.slice(range.end, range.end + 1000),
    })
  }

  const handleCustomSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault()
    const instruction = customInstruction.trim()
    if (!instruction) {
      return
    }
    runAction('custom', instruction)
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (composingRef.current || event.nativeEvent.isComposing) {
      return
    }

    if (event.key === 'Tab' && suggestion?.text) {
      event.preventDefault()
      const caret = event.currentTarget.selectionStart
      const nextText = text.slice(0, caret) + suggestion.text + text.slice(caret)
      const nextCaret = caret + suggestion.text.length
      cancelSuggestion()
      setText(nextText)
      setSelection({ start: nextCaret, end: nextCaret })
      window.requestAnimationFrame(() => {
        textareaRef.current?.setSelectionRange(nextCaret, nextCaret)
      })
      return
    }

    if (event.key === 'Escape' && suggestion) {
      event.preventDefault()
      cancelSuggestion()
    }
  }

  const handleReplace = (): void => {
    if (!action || action.status !== 'ready') {
      return
    }

    const nextText =
      text.slice(0, action.selection.start) + action.result + text.slice(action.selection.end)
    const nextSelection = {
      start: action.selection.start,
      end: action.selection.start + action.result.length,
    }
    setText(nextText)
    clearAction()
    focusSelection(nextSelection)
  }

  const handleDiscard = (): void => {
    const range = action?.selection
    cancelAction()
    if (range) {
      focusSelection(range)
    }
  }

  const handleRegenerate = (): void => {
    if (!action) {
      return
    }
    runAction(action.kind, action.instruction, action.selection)
  }

  const handleScroll = (target: HTMLTextAreaElement): void => {
    if (mirrorRef.current) {
      mirrorRef.current.scrollTop = target.scrollTop
      mirrorRef.current.scrollLeft = target.scrollLeft
    }
    window.requestAnimationFrame(updateFloatingPosition)
  }

  const floatingStyle: CSSProperties | undefined = floatingPosition
    ? {
        left: floatingPosition.left,
        top: floatingPosition.top,
        transform: floatingPosition.above ? 'translate(-50%, -100%)' : 'translateX(-50%)',
      }
    : undefined

  const mirrorContent = (() => {
    if (highlightedSelection) {
      return (
        <>
          <span className="text-transparent">{text.slice(0, highlightedSelection.start)}</span>
          <span ref={selectionSpanRef} className="rounded-sm bg-primary/15 text-transparent">
            {text.slice(highlightedSelection.start, highlightedSelection.end)}
          </span>
          <span className="text-transparent">{text.slice(highlightedSelection.end)}</span>
        </>
      )
    }

    if (suggestion) {
      return (
        <>
          <span className="text-transparent">{text.slice(0, selection.start)}</span>
          <span className="text-muted-foreground/50">
            {suggestion.text}
            {suggestion.status === 'streaming' ? (
              <LoaderCircle
                aria-hidden="true"
                className="ml-1 inline size-3 animate-spin align-[-0.1em]"
              />
            ) : null}
          </span>
          <span className="text-transparent">{text.slice(selection.start)}</span>
        </>
      )
    }

    return <span className="text-transparent">{text}</span>
  })()

  return (
    <div className="space-y-3">
      <div ref={editorRef} className="relative min-h-[420px]">
        <div
          ref={mirrorRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden whitespace-pre-wrap break-words rounded-md border border-transparent px-4 py-4 text-sm leading-6 tracking-normal"
        >
          {mirrorContent}
          {'\u200b'}
        </div>
        <Textarea
          ref={textareaRef}
          aria-label={t('playground.editor.label')}
          className="absolute inset-0 z-10 h-full min-h-0 resize-none overflow-auto whitespace-pre-wrap break-words bg-transparent px-4 py-4 text-sm leading-6 tracking-normal dark:bg-transparent"
          disabled={disabled}
          readOnly={Boolean(action)}
          placeholder={t('playground.editor.placeholder')}
          value={text}
          onChange={(event) => {
            cancelSuggestion()
            setText(event.currentTarget.value)
            setSelection({
              start: event.currentTarget.selectionStart,
              end: event.currentTarget.selectionEnd,
            })
            setCustomOpen(false)
          }}
          onCompositionStart={() => {
            composingRef.current = true
            setIsComposing(true)
            cancelSuggestion()
          }}
          onCompositionEnd={(event) => {
            composingRef.current = false
            setIsComposing(false)
            setSelection({
              start: event.currentTarget.selectionStart,
              end: event.currentTarget.selectionEnd,
            })
          }}
          onFocus={() => setIsFocused(true)}
          onBlur={() => {
            setIsFocused(false)
            cancelSuggestion()
          }}
          onKeyDown={handleKeyDown}
          onScroll={(event) => handleScroll(event.currentTarget)}
          onSelect={(event) => syncSelection(event.currentTarget)}
        />

        {toolbarVisible && !customOpen && floatingPosition ? (
          <div
            className="absolute z-30 flex max-w-[calc(100%-1rem)] flex-wrap items-center justify-center gap-1 rounded-lg border border-border bg-popover p-1 shadow-lg"
            style={floatingStyle}
          >
            {actionKinds.map((kind) => (
              <Button
                key={kind}
                type="button"
                variant="ghost"
                size="xs"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => runAction(kind, null)}
              >
                {t(`playground.actions.${kind}`)}
              </Button>
            ))}
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => setCustomOpen(true)}
            >
              {t('playground.actions.custom')}
            </Button>
          </div>
        ) : null}

        {toolbarVisible && customOpen && floatingPosition ? (
          <form
            className="absolute z-30 flex w-[min(28rem,calc(100%-1rem))] items-center gap-2 rounded-lg border border-border bg-popover p-2 shadow-lg"
            style={floatingStyle}
            onSubmit={handleCustomSubmit}
          >
            <Input
              autoFocus
              aria-label={t('playground.custom.placeholder')}
              placeholder={t('playground.custom.placeholder')}
              value={customInstruction}
              onChange={(event) => setCustomInstruction(event.currentTarget.value)}
            />
            <Button
              type="submit"
              size="icon-sm"
              disabled={!customInstruction.trim()}
              aria-label={t('playground.custom.submit')}
              title={t('playground.custom.submit')}
            >
              <Send aria-hidden="true" />
            </Button>
          </form>
        ) : null}

        {action && floatingPosition ? (
          <div
            role="dialog"
            aria-label={t('playground.preview.title')}
            className="absolute z-30 w-[min(32rem,calc(100%-1rem))] space-y-3 rounded-xl border border-border bg-popover p-4 text-popover-foreground shadow-xl"
            style={floatingStyle}
          >
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-sm font-semibold">{t('playground.preview.title')}</h3>
              {action.status === 'streaming' ? (
                <LoaderCircle
                  aria-label={t('playground.preview.generating')}
                  className="size-4 animate-spin text-muted-foreground"
                />
              ) : null}
            </div>
            <div
              className={cn(
                'max-h-52 min-h-20 overflow-auto whitespace-pre-wrap rounded-lg bg-muted/50 p-3 text-sm leading-6',
                action.status === 'failed' && 'text-destructive',
              )}
            >
              {action.status === 'failed'
                ? action.error || t('playground.preview.generationFailed')
                : action.result || t('playground.preview.waiting')}
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <Button
                type="button"
                size="sm"
                onClick={handleReplace}
                disabled={action.status !== 'ready' || !action.result}
              >
                {t('playground.preview.replace')}
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={handleDiscard}>
                {t('playground.preview.discard')}
              </Button>
              <Button type="button" variant="secondary" size="sm" onClick={handleRegenerate}>
                {t('playground.preview.regenerate')}
              </Button>
            </div>
          </div>
        ) : null}
      </div>

      <p className="text-xs leading-5 text-muted-foreground">
        {autocompleteAvailable && autoCompleteEnabled
          ? t('playground.editor.hint')
          : t('playground.editor.autocompleteDisabledHint')}
      </p>
    </div>
  )
}
