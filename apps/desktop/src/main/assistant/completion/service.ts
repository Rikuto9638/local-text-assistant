import { randomUUID } from 'node:crypto'

import type { RichContextCapture } from '@shared/contracts/context'
import type { PersistedSettings } from '@shared/contracts/settings'
import type { AssistantSettings, NativeInputActivity, NativeStatePort } from '../dependencies'
import type { SurfaceCoordinatorPort, SurfaceLease } from '../overlay/ports'
import type { CompletionExecutor } from './executor'
import type { CompletionTargetProvider } from './ports'
import type { CompletionState, CompletionSuggestion } from './state'
import { projectAssistantContext } from '../context/projection'

const acceptCommand = 'accept'
const dismissCommand = 'dismiss'

type InsertedContext = {
  target: RichContextCapture['target']
  before: string
  after: string
}

export class InlineCompletionService {
  private readonly observerId = randomUUID()
  private readonly disposers: Array<() => void>
  private settings: PersistedSettings | null = null
  private state: CompletionState = { kind: 'idle' }
  private insertedContext: InsertedContext | null = null
  private revision = 0
  private observationActive = false
  private observationTransition: Promise<void> = Promise.resolve()
  private suspended = false
  private disposed = false

  constructor(
    private readonly target: CompletionTargetProvider,
    private readonly nativeState: NativeStatePort,
    private readonly assistantSettings: AssistantSettings,
    private readonly surfaces: SurfaceCoordinatorPort,
    private readonly executor: CompletionExecutor,
  ) {
    this.disposers = [
      target.onInputActivity((activity) => this.handleInputActivity(activity)),
      target.onInputCommandRequested((requested) => {
        if (
          this.state.kind !== 'visible' ||
          requested.sessionId !== this.state.suggestion.sessionId
        ) {
          return
        }
        if (requested.command === acceptCommand) {
          void this.commit(this.state).catch((error) => {
            console.error('Could not commit native text insertion.', error)
          })
          return
        }
        if (requested.command === dismissCommand) {
          this.cancel()
        }
      }),
      target.onInputInterceptionDismissed((dismissed) => {
        if (
          (this.state.kind === 'preparing' || this.state.kind === 'visible') &&
          dismissed.sessionId === this.state.suggestion.sessionId
        ) {
          this.cancel(false)
        }
      }),
      nativeState.onStateChanged(() => this.reconcileObservation()),
      surfaces.onAvailabilityChanged(() => {
        if (!surfaces.isAvailable('completion')) {
          this.cancel()
        }
        this.reconcileObservation()
      }),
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
      this.surfaces.isAvailable('completion') &&
      this.nativeState.getState().status === 'ready',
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
          this.observationActive = await this.target.startInputObservation(this.observerId)
          return
        }
        await this.target.stopInputObservation(this.observerId)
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
    if (this.state.kind === 'committing') {
      this.state.pendingActivity = activity
      if (activity.kind !== 'textChanged') {
        this.insertedContext = null
      }
      return
    }
    if (activity.kind !== 'textChanged') {
      this.insertedContext = null
    }
    this.cancel()
    if (!this.surfaces.isAvailable('completion')) {
      return
    }
    if (activity.kind !== 'textChanged' && activity.kind !== 'potentialTextEdit') {
      return
    }

    const revision = this.revision
    const delayMs = this.settings?.assistant.autocomplete.delayMs ?? 500
    const timer = setTimeout(() => {
      if (this.state.kind !== 'waiting' || this.state.revision !== revision) {
        return
      }
      void this.generate(revision).catch((error) => {
        if (this.isCurrent(revision)) {
          this.cancel()
        }
        console.error('Could not generate inline completion.', error)
      })
    }, delayMs)
    this.state = { kind: 'waiting', revision, timer }
  }

  private async generate(revision: number): Promise<void> {
    if (!this.isCurrent(revision) || !this.surfaces.isAvailable('completion')) {
      return
    }
    this.state = { kind: 'capturing', revision }
    const result = await this.target.captureTarget(randomUUID())
    const capture = result.ok ? result.session.context : null
    if (
      !this.isCurrent(revision) ||
      this.state.kind !== 'capturing' ||
      !result.ok ||
      !capture ||
      !this.isEligible(capture)
    ) {
      if (result.ok) {
        await result.session.release()
      }
      this.finishRevision(revision)
      return
    }
    if (this.matchesInsertedContext(capture)) {
      this.insertedContext = null
      await result.session.release()
      this.finishRevision(revision)
      return
    }
    this.insertedContext = null

    const abortController = new AbortController()
    this.state = { kind: 'generating', revision, abortController }
    let text: string
    try {
      text = await this.executor.complete(
        {
          context: projectAssistantContext(capture),
          profile: this.assistantSettings.getSnapshot().profile,
          language: {
            mode: 'source',
            appLanguage: this.assistantSettings.getSnapshot().language,
          },
        },
        abortController.signal,
      )
    } catch (error) {
      await result.session.release()
      if (!abortController.signal.aborted) {
        this.finishRevision(revision)
        throw error
      }
      return
    }
    if (
      !text ||
      !this.isCurrent(revision) ||
      this.state.kind !== 'generating' ||
      this.state.abortController !== abortController
    ) {
      await result.session.release()
      this.finishRevision(revision)
      return
    }

    const suggestion: CompletionSuggestion = {
      revision,
      surfaceId: randomUUID(),
      sessionId: randomUUID(),
      target: result.session,
      text,
    }
    const surface = this.surfaces.acquire('completion', suggestion.surfaceId, () =>
      this.handleSurfaceRevoked(suggestion.surfaceId),
    )
    if (!surface) {
      await result.session.release()
      this.finishRevision(revision)
      return
    }

    this.state = { kind: 'preparing', suggestion, surface }
    const prepared = await surface.present(
      {
        surfaceId: suggestion.surfaceId,
        kind: 'completion',
        language: this.assistantSettings.getSnapshot().language,
        text,
      },
      capture.caret.caretRect!,
    )
    if (!this.isPreparing(suggestion, surface)) {
      await surface.dismiss()
      await suggestion.target.release()
      return
    }
    if (!prepared) {
      this.cancel()
      return
    }

    const activated = await suggestion.target.activateInputInterception({
      sessionId: suggestion.sessionId,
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
    if (!this.isPreparing(suggestion, surface)) {
      await surface.dismiss()
      if (activated.ok) {
        await suggestion.target.deactivateInputInterception(suggestion.sessionId)
      }
      await suggestion.target.release()
      return
    }
    if (!activated.ok) {
      console.error(
        `Native input interception failed: ${activated.error.code}: ${activated.error.debugMessage}`,
      )
      this.cancel(false)
      return
    }

    this.state = { kind: 'visible', suggestion, surface }
    if (!surface.reveal()) {
      this.cancel()
    }
  }

  private isEligible(capture: RichContextCapture): boolean {
    return (
      capture.control.isEditable &&
      capture.control.isReadOnly !== true &&
      !capture.control.isPassword &&
      capture.selection.status === 'empty' &&
      capture.caret.caretPosition === 'end' &&
      capture.caret.caretRect !== null &&
      capture.caret.before.trim().length > 0
    )
  }

  private isCurrent(revision: number): boolean {
    return this.isEnabled() && revision === this.revision
  }

  private isPreparing(suggestion: CompletionSuggestion, surface: SurfaceLease): boolean {
    return (
      this.state.kind === 'preparing' &&
      this.state.suggestion === suggestion &&
      this.state.surface === surface &&
      this.isCurrent(suggestion.revision)
    )
  }

  private async commit(visible: Extract<CompletionState, { kind: 'visible' }>): Promise<void> {
    if (this.state !== visible) {
      return
    }
    const committing: Extract<CompletionState, { kind: 'committing' }> = {
      kind: 'committing',
      suggestion: visible.suggestion,
      surface: visible.surface,
      pendingActivity: null,
    }
    this.state = committing
    this.revision += 1
    await visible.surface.dismiss()
    try {
      const result = await visible.suggestion.target.insertText(visible.suggestion.text)
      if (!result.ok) {
        console.error(
          `Native text insertion failed: ${result.error.code}: ${result.error.debugMessage}`,
        )
      } else {
        this.insertedContext = {
          target: visible.suggestion.target.context.target,
          before: visible.suggestion.target.context.caret.before + visible.suggestion.text,
          after: visible.suggestion.target.context.caret.after,
        }
      }
    } catch (error) {
      console.error('Native text insertion failed.', error)
    }
    try {
      await visible.suggestion.target.deactivateInputInterception(visible.suggestion.sessionId)
    } catch (error) {
      console.error('Could not deactivate native input interception.', error)
    }
    try {
      await visible.suggestion.target.release()
    } catch (error) {
      console.error('Could not release completion context.', error)
    }

    const pendingActivity = this.state === committing ? committing.pendingActivity : null
    if (this.state === committing) {
      this.state = { kind: 'idle' }
    }
    if (pendingActivity) {
      this.handleInputActivity(pendingActivity)
    }
  }

  private cancel(deactivateInput = true): void {
    this.revision += 1
    const current = this.state
    this.state = { kind: 'idle' }
    switch (current.kind) {
      case 'waiting':
        clearTimeout(current.timer)
        break
      case 'generating':
        current.abortController.abort(new Error('Inline completion was superseded.'))
        break
      case 'preparing':
      case 'visible':
        void current.surface.dismiss().catch((error) => {
          console.error('Could not dismiss inline completion.', error)
        })
        if (deactivateInput) {
          void current.suggestion.target
            .deactivateInputInterception(current.suggestion.sessionId)
            .catch((error) => {
              console.error('Could not deactivate native input interception.', error)
            })
        }
        void current.suggestion.target.release().catch((error) => {
          console.error('Could not release completion context.', error)
        })
        break
      case 'committing':
        break
      case 'idle':
      case 'capturing':
        break
    }
  }

  private finishRevision(revision: number): void {
    if (revision === this.revision) {
      this.state = { kind: 'idle' }
    }
  }

  private handleSurfaceRevoked(surfaceId: string): void {
    if (
      (this.state.kind === 'preparing' || this.state.kind === 'visible') &&
      this.state.suggestion.surfaceId === surfaceId
    ) {
      this.cancel()
    }
  }

  private matchesInsertedContext(capture: RichContextCapture): boolean {
    const inserted = this.insertedContext
    if (!inserted || !this.matchesTarget(inserted.target, capture.target)) {
      return false
    }

    const expectedBefore = this.normalizeLineEndings(inserted.before)
    const actualBefore = this.normalizeLineEndings(capture.caret.before)
    const beforeMatches =
      expectedBefore === actualBefore ||
      (capture.caret.beforeTruncated && expectedBefore.endsWith(actualBefore))
    return (
      beforeMatches &&
      this.normalizeLineEndings(inserted.after) === this.normalizeLineEndings(capture.caret.after)
    )
  }

  private matchesTarget(
    expected: RichContextCapture['target'],
    actual: RichContextCapture['target'],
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
          await this.target.stopInputObservation(this.observerId)
          this.observationActive = false
        }
      })
      .catch((error) => {
        console.error('Could not stop native input observation.', error)
      })
  }
}
