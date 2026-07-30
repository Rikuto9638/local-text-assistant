import { Keyboard, RotateCcw } from 'lucide-react'
import { useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@renderer/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@renderer/components/ui/card'
import { formatKeyboardShortcut, shortcutFromKeyboardEvent } from '@renderer/lib/keyboard-shortcuts'
import { cn } from '@renderer/lib/utils'
import { useSettingsStore } from '@renderer/stores/settings-store'
import {
  actionShortcutIdByAction,
  defaultKeyboardShortcuts,
  type KeyboardShortcut,
  type ShortcutId,
  type ShortcutSettings,
  type ShortcutSettingsPatch,
} from '@shared/contracts/settings'
import { isReservedActionShortcut, keyboardShortcutIdentity } from '@shared/keyboard-shortcuts'
import type { AssistantAction } from '@shared/contracts/surface'
import { useShortcutCaptureSession } from '../hooks/use-shortcut-capture-session'

const readingActionOrder = [
  'explain',
  'summarize',
  'ask',
] as const satisfies readonly AssistantAction[]

const writingActionOrder = [
  'polish',
  'translate',
  'shorten',
  'expand',
  'draft',
  'continue',
] as const satisfies readonly AssistantAction[]

const shortcutLabels: Record<ShortcutId, string> = {
  'assistant.activate': 'shortcuts.activation.label',
  'assistant.action.explain': 'shortcuts.actions.items.explain',
  'assistant.action.translate': 'shortcuts.actions.items.translate',
  'assistant.action.polish': 'shortcuts.actions.items.polish',
  'assistant.action.shorten': 'shortcuts.actions.items.shorten',
  'assistant.action.expand': 'shortcuts.actions.items.expand',
  'assistant.action.summarize': 'shortcuts.actions.items.summarize',
  'assistant.action.ask': 'shortcuts.actions.items.ask',
  'assistant.action.draft': 'shortcuts.actions.items.draft',
  'assistant.action.continue': 'shortcuts.actions.items.continue',
}

type ShortcutRowProps = {
  shortcutId: ShortcutId
  shortcut: KeyboardShortcut
  defaultShortcut: KeyboardShortcut
  capturing: boolean
  disabled: boolean
  conflicted: boolean
  invalid: boolean
  capturePreview: string
  onBeginCapture(shortcutId: ShortcutId): void
  onEndCapture(): void
  onKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>, shortcutId: ShortcutId): void
  onReset(shortcutId: ShortcutId): void
}

function ShortcutRow({
  shortcutId,
  shortcut,
  defaultShortcut,
  capturing,
  disabled,
  conflicted,
  invalid,
  capturePreview,
  onBeginCapture,
  onEndCapture,
  onKeyDown,
  onReset,
}: ShortcutRowProps): React.JSX.Element {
  const { t } = useTranslation()
  const hasError = conflicted || (capturing && invalid)
  const isDefault = keyboardShortcutIdentity(shortcut) === keyboardShortcutIdentity(defaultShortcut)

  return (
    <div className="grid gap-2 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-5">
      <div className="min-w-0">
        <div className="font-medium text-foreground">{t(shortcutLabels[shortcutId])}</div>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={disabled}
          aria-label={t('shortcuts.captureLabel', { shortcut: t(shortcutLabels[shortcutId]) })}
          aria-invalid={hasError}
          className={cn(
            'inline-flex min-h-10 min-w-48 items-center justify-center rounded-lg border bg-background px-3 font-mono text-sm font-medium shadow-xs outline-none transition-colors',
            'hover:bg-accent focus-visible:ring-[3px]',
            'disabled:cursor-not-allowed disabled:opacity-50',
            !hasError && 'focus-visible:border-ring focus-visible:ring-ring/50',
            capturing && !hasError && 'border-primary ring-[3px] ring-primary/15',
            hasError &&
              'border-destructive text-destructive ring-[3px] ring-destructive/15 focus-visible:border-destructive focus-visible:ring-destructive/20',
          )}
          onClick={() => onBeginCapture(shortcutId)}
          onBlur={onEndCapture}
          onKeyDown={(event) => onKeyDown(event, shortcutId)}
        >
          {capturing ? capturePreview : formatKeyboardShortcut(shortcut)}
        </button>
        <Button
          type="button"
          variant="outline"
          size="icon-lg"
          disabled={disabled || isDefault}
          title={t('shortcuts.reset')}
          aria-label={t('shortcuts.resetLabel', { shortcut: t(shortcutLabels[shortcutId]) })}
          onClick={() => onReset(shortcutId)}
        >
          <RotateCcw aria-hidden="true" />
        </Button>
      </div>
    </div>
  )
}

function conflictingShortcutIds(shortcuts: ShortcutSettings): Set<ShortcutId> {
  const idsByShortcut = new Map<string, ShortcutId[]>()
  for (const [shortcutId, shortcut] of Object.entries(shortcuts)) {
    const identity = keyboardShortcutIdentity(shortcut)
    const ids = idsByShortcut.get(identity) ?? []
    ids.push(shortcutId as ShortcutId)
    idsByShortcut.set(identity, ids)
  }

  return new Set([...idsByShortcut.values()].filter((shortcutIds) => shortcutIds.length > 1).flat())
}

export function ShortcutsPage(): React.JSX.Element {
  const { t } = useTranslation()
  const committedSettings = useSettingsStore((state) => state.committedSettings)
  const operations = useSettingsStore((state) => state.operations)
  const saveShortcuts = useSettingsStore((state) => state.saveShortcuts)
  const [capturingId, setCapturingId] = useState<ShortcutId | null>(null)
  const [capturePreview, setCapturePreview] = useState<string | null>(null)
  const [invalid, setInvalid] = useState(false)
  const [drafts, setDrafts] = useState<ShortcutSettingsPatch>({})
  const captureSession = useShortcutCaptureSession()
  const captureInitialDraft = useRef<{
    shortcutId: ShortcutId
    shortcut: KeyboardShortcut | undefined
  } | null>(null)

  if (!committedSettings) {
    return (
      <section className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
        {t('shortcuts.unavailable')}
      </section>
    )
  }

  const beginCapture = async (shortcutId: ShortcutId): Promise<void> => {
    if (!(await captureSession.begin())) {
      return
    }
    captureInitialDraft.current = {
      shortcutId,
      shortcut: drafts[shortcutId],
    }
    setCapturingId(shortcutId)
    setCapturePreview(null)
    setInvalid(false)
  }

  const endCapture = (): void => {
    setCapturingId(null)
    setCapturePreview(null)
    setInvalid(false)
    captureSession.end()
  }

  const cancelCapture = (): void => {
    const initialDraft = captureInitialDraft.current
    if (initialDraft && initialDraft.shortcutId === capturingId) {
      setDrafts((current) => {
        const next = { ...current }
        if (initialDraft.shortcut) {
          next[initialDraft.shortcutId] = initialDraft.shortcut
        } else {
          delete next[initialDraft.shortcutId]
        }
        return next
      })
    }
    endCapture()
  }

  const saveCandidate = (shortcutId: ShortcutId, candidate: KeyboardShortcut): void => {
    if (shortcutId === 'assistant.activate' && candidate.modifiers.length === 0) {
      setInvalid(true)
      return
    }
    if (shortcutId !== 'assistant.activate' && isReservedActionShortcut(candidate)) {
      setInvalid(false)
      return
    }

    const nextDrafts = {
      ...drafts,
      [shortcutId]: candidate,
    }
    const nextShortcuts = {
      ...committedSettings.shortcuts,
      ...nextDrafts,
    }
    setDrafts(nextDrafts)
    setInvalid(false)
    if (conflictingShortcutIds(nextShortcuts).size > 0) {
      return
    }

    endCapture()
    void saveShortcuts(nextDrafts)
      .then(() => setDrafts({}))
      .catch(() => {
        // The settings store reports the error and restores committed shortcuts.
        setDrafts({})
      })
  }

  const handleKeyDown = (
    event: ReactKeyboardEvent<HTMLButtonElement>,
    shortcutId: ShortcutId,
  ): void => {
    if (capturingId !== shortcutId) {
      return
    }
    event.preventDefault()
    event.stopPropagation()
    if (event.repeat) {
      return
    }

    const candidate = shortcutFromKeyboardEvent(event.nativeEvent)
    if (!candidate) {
      setInvalid(false)
      return
    }
    if (candidate.key === 'Escape' && candidate.modifiers.length === 0) {
      cancelCapture()
      return
    }
    if (isReservedActionShortcut(candidate)) {
      setCapturePreview(null)
      setInvalid(false)
      return
    }

    setCapturePreview(formatKeyboardShortcut(candidate))
    saveCandidate(shortcutId, candidate)
  }

  const resetShortcut = (shortcutId: ShortcutId): void => {
    saveCandidate(shortcutId, defaultKeyboardShortcuts[shortcutId])
  }

  const effectiveShortcuts = {
    ...committedSettings.shortcuts,
    ...drafts,
  }
  const conflictedIds = conflictingShortcutIds(effectiveShortcuts)
  const isSaving = operations['shortcuts.batch'].status === 'saving'

  const renderRow = (shortcutId: ShortcutId): React.JSX.Element => (
    <ShortcutRow
      key={shortcutId}
      shortcutId={shortcutId}
      shortcut={effectiveShortcuts[shortcutId]}
      defaultShortcut={defaultKeyboardShortcuts[shortcutId]}
      capturing={capturingId === shortcutId}
      disabled={isSaving}
      conflicted={conflictedIds.has(shortcutId)}
      invalid={capturingId === shortcutId && invalid}
      capturePreview={capturePreview ?? t('shortcuts.recording')}
      onBeginCapture={beginCapture}
      onEndCapture={endCapture}
      onKeyDown={handleKeyDown}
      onReset={resetShortcut}
    />
  )

  return (
    <section className="space-y-6">
      <div className="space-y-1.5">
        <h1 className="text-2xl font-semibold tracking-[-0.025em] text-foreground md:text-[28px]">
          {t('shortcuts.title')}
        </h1>
        <p className="max-w-2xl text-sm leading-6 text-muted-foreground">
          {t('shortcuts.description')}
        </p>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-start gap-3">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Keyboard aria-hidden="true" className="size-[18px]" />
            </div>
            <div className="space-y-1">
              <CardTitle className="font-semibold">{t('shortcuts.card.title')}</CardTitle>
              <CardDescription>{t('shortcuts.card.description')}</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="pb-6">
            <div className="pb-1">
              <h2 className="text-base font-semibold tracking-tight text-foreground">
                {t('shortcuts.activation.title')}
              </h2>
            </div>
            {renderRow('assistant.activate')}
          </div>

          <div className="border-t border-border py-6">
            <div className="pb-1">
              <h2 className="text-base font-semibold tracking-tight text-foreground">
                {t('shortcuts.groups.reading.title')}
              </h2>
            </div>
            {readingActionOrder.map((action) => renderRow(actionShortcutIdByAction[action]))}
          </div>

          <div className="border-t border-border pt-6">
            <div className="pb-1">
              <h2 className="text-base font-semibold tracking-tight text-foreground">
                {t('shortcuts.groups.writing.title')}
              </h2>
            </div>
            {writingActionOrder.map((action) => renderRow(actionShortcutIdByAction[action]))}
          </div>
        </CardContent>
      </Card>
    </section>
  )
}
