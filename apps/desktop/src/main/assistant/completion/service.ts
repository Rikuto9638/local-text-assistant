import { randomUUID } from 'node:crypto'

import type { EditableContextCapture } from '@shared/contracts/context'
import type { PersistedSettings } from '@shared/contracts/settings'
import type {
  AssistantNativeIntegration,
  AssistantSettings,
  NativeInputActivity,
} from '../dependencies'
import type { AssistantOverlayController } from '../overlay/controller'
import type { CompletionExecutor } from './executor'

const acceptCommand = 'accept'
const dismissCommand = 'dismiss'

type ActiveCompletion = {
  surfaceId: string
  sessionId: string
  capture: EditableContextCapture
  text: string
}

type InsertedContext = {
  target: EditableContextCapture['target']
  before: string
  after: string
}

export class InlineCompletionService {
  private readonly observerId = randomUUID()
  private readonly disposers: Array<() => void>
  private settings: PersistedSettings | null = null
  private debounceTimer: NodeJS.Timeout | null = null
  private operation: AbortController | null = null
  private active: ActiveCompletion | null = null
  private insertedContext: InsertedContext | null = null
  private generation = 0
  private observationActive = false
  private observationTransition: Promise<void> = Promise.resolve()
  private suspended = false
  private disposed = false

  constructor(
    private readonly native: AssistantNativeIntegration,
    private readonly assistantSettings: AssistantSettings,
    private readonly overlay: AssistantOverlayController,
    private readonly executor: CompletionExecutor,
  ) {
    this.disposers = [
      native.onInputActivity((activity) => this.handleInputActivity(activity)),
      native.onInputCommandRequested((requested) => {
        if (requested.sessionId !== this.active?.sessionId) {
          return
        }
        if (requested.command === acceptCommand) {
          void this.commit(this.active).catch((error) => {
            console.error('Could not commit native text insertion.', error)
          })
          return
        }
        if (requested.command === dismissCommand) {
          this.clearActive(true)
        }
      }),
      native.onInputInterceptionDismissed((dismissed) => {
        if (dismissed.sessionId === this.active?.sessionId) {
          this.clearActive(false)
        }
      }),
      native.onStateChanged(() => this.reconcileObservation()),
      overlay.onActionSurfaceStarted(() => this.cancel()),
    ]
  }

  applySettings(settings: PersistedSettings): void {
    this.settings = settings
    if (!this.isEnabled()) {
      this.cancel()
    }
    this.reconcileObservation()
  }

  setSuspended(suspended: boolean): void {
    if (this.suspended === suspended) {
      return
    }
    this.suspended = suspended
    if (suspended) {
      this.cancel()
    }
    this.reconcileObservation()
  }

  private isEnabled(): boolean {
    return Boolean(
      !this.disposed &&
      !this.suspended &&
      this.settings?.assistant.enabled &&
      this.settings.assistant.features.autocomplete &&
      this.native.getState().status === 'ready',
    )
  }

  private reconcileObservation(): void {
    const shouldObserve = this.isEnabled()
    this.observationTransition = this.observationTransition
      .then(async () => {
        if (shouldObserve === this.observationActive || this.disposed) {
          return
        }
        if (shouldObserve) {
          this.observationActive = await this.native.startInputObservation(this.observerId)
          return
        }
        await this.native.stopInputObservation(this.observerId)
        this.observationActive = false
      })
      .catch((error) => {
        this.observationActive = false
        console.error('Could not update native input observation.', error)
      })
  }

  private handleInputActivity(activity: NativeInputActivity): void {
    if (!this.isEnabled()) {
      return
    }
    if (activity.kind !== 'textChanged') {
      this.insertedContext = null
    }
    this.cancel()
    if (
      (activity.kind !== 'textChanged' && activity.kind !== 'potentialTextEdit') ||
      this.overlay.isActionSurfaceActive()
    ) {
      return
    }

    const generation = this.generation
    const delayMs = this.settings?.assistant.autocomplete.delayMs ?? 500
    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = null
      void this.generate(generation).catch((error) => {
        console.error('Could not generate inline completion.', error)
      })
    }, delayMs)
  }

  private async generate(generation: number): Promise<void> {
    if (!this.isCurrent(generation) || this.overlay.isActionSurfaceActive()) {
      return
    }

    const result = await this.native.captureEditable(randomUUID())
    if (!this.isCurrent(generation) || !result.ok || !this.isEligible(result.capture)) {
      return
    }
    if (this.matchesInsertedContext(result.capture)) {
      this.insertedContext = null
      return
    }
    this.insertedContext = null

    const operation = new AbortController()
    this.operation = operation
    let text: string
    try {
      text = await this.executor.complete(
        {
          context: result.capture,
          language: this.assistantSettings.getSnapshot().language,
        },
        operation.signal,
      )
    } catch (error) {
      if (!operation.signal.aborted) {
        throw error
      }
      return
    } finally {
      if (this.operation === operation) {
        this.operation = null
      }
    }
    if (!text || !this.isCurrent(generation) || operation.signal.aborted) {
      return
    }

    const surfaceId = randomUUID()
    const sessionId = randomUUID()
    const active = {
      surfaceId,
      sessionId,
      capture: result.capture,
      text,
    }
    this.active = active
    const prepared = await this.overlay.prepareCompletion(
      surfaceId,
      text,
      this.assistantSettings.getSnapshot().language,
      result.capture.input.caretRect!,
    )
    if (!prepared || !this.isCurrent(generation) || this.active !== active) {
      this.clearActive(true)
      return
    }

    const activated = await this.native.activateInputInterception({
      sessionId,
      contextToken: result.capture.contextToken,
      bindings: [
        {
          shortcut: { modifiers: [], key: 'Tab' },
          command: acceptCommand,
          suppress: true,
        },
        {
          shortcut: { modifiers: [], key: 'Escape' },
          command: dismissCommand,
          suppress: true,
        },
      ],
      dismissOnOtherKeyboardInput: true,
      dismissOnPointerInput: true,
      dismissOnFocusChange: true,
    })
    if (!activated || !this.isCurrent(generation) || this.active !== active) {
      this.clearActive(activated)
      return
    }

    if (!this.overlay.revealCompletion(surfaceId)) {
      this.clearActive(true)
    }
  }

  private isEligible(capture: EditableContextCapture): boolean {
    return (
      capture.control.isEditable &&
      capture.control.isReadOnly !== true &&
      !capture.control.isPassword &&
      capture.selection.status === 'empty' &&
      capture.input.caretPosition === 'end' &&
      capture.input.caretRect !== null &&
      capture.input.before.trim().length > 0
    )
  }

  private isCurrent(generation: number): boolean {
    return this.isEnabled() && generation === this.generation
  }

  private async commit(active: ActiveCompletion): Promise<void> {
    if (this.active !== active) {
      return
    }
    this.generation += 1
    this.active = null
    await this.overlay.dismissCompletion(active.surfaceId)
    try {
      const result = await this.native.insertText(active.capture.contextToken, active.text)
      if (!result.inserted) {
        console.error(`Native text insertion failed: ${result.errorCode ?? 'unknown error'}`)
      } else {
        this.insertedContext = {
          target: active.capture.target,
          before: active.capture.input.before + active.text,
          after: active.capture.input.after,
        }
      }
    } finally {
      await this.native.deactivateInputInterception(active.sessionId)
    }
  }

  private cancel(): void {
    this.generation += 1
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer)
      this.debounceTimer = null
    }
    this.operation?.abort(new Error('Inline completion was superseded.'))
    this.operation = null
    this.clearActive(true)
  }

  private matchesInsertedContext(capture: EditableContextCapture): boolean {
    const inserted = this.insertedContext
    if (!inserted || !this.matchesTarget(inserted.target, capture.target)) {
      return false
    }

    const expectedBefore = this.normalizeLineEndings(inserted.before)
    const actualBefore = this.normalizeLineEndings(capture.input.before)
    const beforeMatches =
      expectedBefore === actualBefore ||
      (capture.input.beforeTruncated && expectedBefore.endsWith(actualBefore))
    return (
      beforeMatches &&
      this.normalizeLineEndings(inserted.after) === this.normalizeLineEndings(capture.input.after)
    )
  }

  private matchesTarget(
    expected: EditableContextCapture['target'],
    actual: EditableContextCapture['target'],
  ): boolean {
    return (
      expected.window.hwnd === actual.window.hwnd &&
      expected.window.processId === actual.window.processId &&
      expected.focusedControl.automationId === actual.focusedControl.automationId &&
      expected.focusedControl.controlType === actual.focusedControl.controlType &&
      expected.focusedControl.className === actual.focusedControl.className &&
      expected.focusedControl.runtimeId === actual.focusedControl.runtimeId
    )
  }

  private normalizeLineEndings(value: string): string {
    return value.replaceAll('\r\n', '\n')
  }

  private clearActive(deactivate: boolean): void {
    const active = this.active
    if (!active) {
      return
    }
    this.active = null
    void this.overlay.dismissCompletion(active.surfaceId).catch((error) => {
      console.error('Could not dismiss inline completion.', error)
    })
    if (deactivate) {
      void this.native.deactivateInputInterception(active.sessionId).catch((error) => {
        console.error('Could not deactivate native input interception.', error)
      })
    }
  }

  dispose(): void {
    if (this.disposed) {
      return
    }
    this.cancel()
    this.insertedContext = null
    this.disposed = true
    for (const dispose of this.disposers) {
      dispose()
    }
    this.observationTransition = this.observationTransition
      .then(async () => {
        if (this.observationActive) {
          await this.native.stopInputObservation(this.observerId)
          this.observationActive = false
        }
      })
      .catch((error) => {
        console.error('Could not stop native input observation.', error)
      })
  }
}
