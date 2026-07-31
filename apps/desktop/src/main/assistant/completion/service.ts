import { randomUUID } from 'node:crypto'
import { clipboard } from 'electron'

import type { PersistedSettings } from '@shared/contracts/settings'
import type {
  CompletionSurfaceViewState,
  SurfaceResultCommandInput,
} from '@shared/contracts/surface'
import type {
  AssistantSettings,
  NativeStatePort,
  SurfaceNavigationRequested,
} from '../dependencies'
import type { SurfaceCoordinatorPort, SurfaceLease } from '../overlay/ports'
import type { CompletionExecutor } from './executor'
import type {
  CompletionActivity,
  CompletionInputSessionRequest,
  CompletionInsertionContext,
  CompletionTargetProvider,
} from './ports'
import type { CompletionState, CompletionSuggestion } from './state'

const acceptCommand = 'accept'
const dismissCommand = 'dismiss'

type InsertedContext = {
  targetId: string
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
            console.error('Could not commit completion text insertion.', error)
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
      surfaces.onNavigationRequested((requested) => this.handleNavigation(requested)),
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

  async handleResult(input: SurfaceResultCommandInput): Promise<void> {
    if (this.state.kind !== 'visible' || this.state.suggestion.surfaceId !== input.surfaceId) {
      return
    }
    switch (input.command) {
      case 'accept':
        if (!this.state.suggestion.canApply) {
          return
        }
        await this.commit(this.state)
        return
      case 'copy':
        clipboard.writeText(this.state.suggestion.text)
        return
      case 'copyAndClose':
        clipboard.writeText(this.state.suggestion.text)
        this.cancel()
        return
      case 'retry':
        await this.retry(this.state)
        return
      case 'reject':
        this.cancel()
    }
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
        console.error('Could not update input observation.', error)
      })
  }

  private handleInputActivity(activity: CompletionActivity): void {
    if (!this.isEnabled()) {
      return
    }
    if (
      this.state.kind === 'visible' &&
      (activity.kind === 'pointer' || activity.kind === 'focusChanged')
    ) {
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

  private handleNavigation(requested: SurfaceNavigationRequested): void {
    if (this.state.kind !== 'visible' || requested.surfaceId !== this.state.suggestion.surfaceId) {
      return
    }
    if (requested.command === 'copyAndClose') {
      clipboard.writeText(this.state.suggestion.text)
      this.cancel()
      return
    }
    if (requested.command === 'activate') {
      this.cancel()
      return
    }
    if (requested.command === 'next') {
      if (this.state.suggestion.canApply) {
        void this.commit(this.state)
      } else {
        clipboard.writeText(this.state.suggestion.text)
        this.cancel()
      }
    }
  }

  private async generate(revision: number): Promise<void> {
    if (!this.isCurrent(revision) || !this.surfaces.isAvailable('completion')) {
      return
    }
    this.state = { kind: 'capturing', revision }
    const result = await this.target.captureTarget(randomUUID())
    if (!this.isCurrent(revision) || this.state.kind !== 'capturing' || !result.ok) {
      if (result.ok) {
        await result.session.release()
      }
      this.finishRevision(revision)
      return
    }
    if (this.matchesInsertedContext(result.session.insertion)) {
      this.insertedContext = null
      await result.session.release()
      this.finishRevision(revision)
      return
    }
    this.insertedContext = null

    const abortController = new AbortController()
    const disposeInvalidation = result.session.onInvalidated(() => this.cancel())
    this.state = {
      kind: 'generating',
      revision,
      abortController,
      target: result.session,
      disposeInvalidation,
    }
    let text: string
    try {
      text = await this.executor.complete(
        {
          context: result.session.context,
          profile: this.assistantSettings.getSnapshot().profile,
          language: {
            mode: 'source',
            appLanguage: this.assistantSettings.getSnapshot().language,
          },
          target: {
            operation: 'insertAtCaret',
            text: '',
            before: result.session.insertion.before,
            after: result.session.insertion.after,
            beforeTruncated: result.session.insertion.beforeTruncated,
            afterTruncated: result.session.insertion.afterTruncated,
          },
        },
        abortController.signal,
      )
    } catch (error) {
      disposeInvalidation()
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
      disposeInvalidation()
      await result.session.release()
      this.finishRevision(revision)
      return
    }

    const suggestion: CompletionSuggestion = {
      revision,
      surfaceId: randomUUID(),
      sessionId: randomUUID(),
      target: result.session,
      disposeInvalidation,
      text,
      canApply: result.session.canApply,
      errorCode: null,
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
    const bindings: CompletionInputSessionRequest['bindings'] = [
      {
        shortcut: { modifiers: [], key: 'Escape' },
        command: dismissCommand,
        suppress: true,
      },
    ]
    if (suggestion.canApply) {
      bindings.unshift({
        shortcut: { modifiers: [], key: 'Tab' },
        command: acceptCommand,
        suppress: true,
      })
    }
    const activated = await suggestion.target.activateInputInterception({
      sessionId: suggestion.sessionId,
      bindings,
      dismissOnOtherKeyboardInput: true,
      dismissOnPointerInput: true,
      dismissOnFocusChange: true,
    })
    if (!this.isPreparing(suggestion, surface)) {
      return
    }
    if (!activated.ok) {
      console.error(
        `Native input interception failed: ${activated.error.code}: ${activated.error.debugMessage}`,
      )
      this.cancel(false)
      return
    }

    const prepared = await surface.present(this.viewState(suggestion, false), result.session.anchor)
    if (!this.isPreparing(suggestion, surface)) {
      return
    }
    if (!prepared) {
      this.cancel()
      return
    }

    this.state = { kind: 'visible', suggestion, surface }
    if (!surface.reveal()) {
      this.cancel()
    }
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
    if (this.state !== visible || !visible.suggestion.canApply) {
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
    if (!visible.surface.update(this.viewState(visible.suggestion, true))) {
      this.cancel()
      return
    }
    let result
    try {
      result = await visible.suggestion.target.applyTextEdit(visible.suggestion.text)
    } catch (error) {
      console.error('Completion text insertion failed.', error)
      result = {
        ok: false as const,
        error: {
          code: 'textEditFailed',
          debugMessage: error instanceof Error ? error.message : String(error),
        },
      }
    }
    try {
      await visible.suggestion.target.deactivateInputInterception(visible.suggestion.sessionId)
    } catch (error) {
      console.error('Could not deactivate input interception.', error)
    }
    try {
      visible.suggestion.disposeInvalidation()
      await visible.suggestion.target.release()
    } catch (error) {
      console.error('Could not release completion context.', error)
    }

    const pendingActivity = this.state === committing ? committing.pendingActivity : null
    if (result.ok) {
      this.insertedContext = {
        targetId: visible.suggestion.target.insertion.targetId,
        before: visible.suggestion.target.insertion.before + visible.suggestion.text,
        after: visible.suggestion.target.insertion.after,
      }
      await visible.surface.dismiss()
      if (this.state === committing) {
        this.state = { kind: 'idle' }
      }
      return
    }
    if (pendingActivity) {
      await visible.surface.dismiss()
      if (this.state === committing) {
        this.state = { kind: 'idle' }
      }
      this.handleInputActivity(pendingActivity)
      return
    }
    console.error(
      `Completion text insertion failed: ${result.error.code}: ${result.error.debugMessage}`,
    )
    visible.suggestion.canApply = false
    visible.suggestion.errorCode = result.error.code
    if (this.state === committing) {
      this.state = { kind: 'visible', suggestion: visible.suggestion, surface: visible.surface }
      visible.surface.update(this.viewState(visible.suggestion, false))
    }
  }

  private async retry(visible: Extract<CompletionState, { kind: 'visible' }>): Promise<void> {
    if (this.state !== visible) {
      return
    }
    this.state = { kind: 'idle' }
    this.revision += 1
    const revision = this.revision
    visible.suggestion.disposeInvalidation()
    await visible.surface.dismiss()
    try {
      await visible.suggestion.target.deactivateInputInterception(visible.suggestion.sessionId)
    } finally {
      await visible.suggestion.target.release()
    }
    if (this.isCurrent(revision)) {
      await this.generate(revision)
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
        current.suggestion.disposeInvalidation()
        void current.surface.dismiss().catch((error) => {
          console.error('Could not dismiss inline completion.', error)
        })
        if (deactivateInput) {
          void current.suggestion.target
            .deactivateInputInterception(current.suggestion.sessionId)
            .catch((error) => {
              console.error('Could not deactivate input interception.', error)
            })
            .then(() => current.suggestion.target.release())
            .catch((error) => {
              console.error('Could not release completion context.', error)
            })
        } else {
          void current.suggestion.target.release().catch((error) => {
            console.error('Could not release completion context.', error)
          })
        }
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

  private matchesInsertedContext(capture: CompletionInsertionContext): boolean {
    const inserted = this.insertedContext
    if (!inserted || inserted.targetId !== capture.targetId) {
      return false
    }

    const expectedBefore = this.normalizeLineEndings(inserted.before)
    const actualBefore = this.normalizeLineEndings(capture.before)
    const beforeMatches =
      expectedBefore === actualBefore ||
      (capture.beforeTruncated && expectedBefore.endsWith(actualBefore))
    const expectedAfter = this.normalizeLineEndings(inserted.after)
    const actualAfter = this.normalizeLineEndings(capture.after)
    const afterMatches =
      expectedAfter === actualAfter ||
      (capture.afterTruncated && expectedAfter.startsWith(actualAfter))
    return beforeMatches && afterMatches
  }

  private normalizeLineEndings(value: string): string {
    return value.replaceAll('\r\n', '\n')
  }

  private viewState(
    suggestion: CompletionSuggestion,
    isApplying: boolean,
  ): CompletionSurfaceViewState {
    const settings = this.assistantSettings.getSnapshot()
    const warningLimit = settings.assistant.writing.longTextWarningLimit
    return {
      surfaceId: suggestion.surfaceId,
      kind: 'completion',
      language: settings.language,
      contextHint: suggestion.target.context.kind === 'browser-page' ? 'browser-extension' : null,
      text: suggestion.text,
      canApply: suggestion.canApply,
      longTextWarning: warningLimit !== null && Array.from(suggestion.text).length > warningLimit,
      isApplying,
      errorCode: suggestion.errorCode,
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
          await this.target.stopInputObservation(this.observerId)
          this.observationActive = false
        }
      })
      .catch((error) => {
        console.error('Could not stop input observation.', error)
      })
  }
}
