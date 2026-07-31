import { app } from 'electron'
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { once } from 'node:events'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import {
  createMessageConnection,
  StreamMessageReader,
  StreamMessageWriter,
  type MessageConnection,
} from 'vscode-jsonrpc/node'

import type {
  ContextInspectionResult,
  ForegroundEvidenceResult,
  EditableContextCaptureResult,
  InputCaptureResult,
  InsertionCaptureResult,
  PhysicalRect,
  RichContextCaptureResult,
  SelectionCaptureResult,
} from '@shared/contracts/context'
import type { NativeHelperState } from '@shared/contracts/native-helper'
import type { KeyboardShortcut } from '@shared/contracts/settings'
import type { ContextCaptureLimits } from '@shared/contracts/settings'
import type { SurfaceActionShortcut } from '@shared/contracts/surface'
import type { SurfaceKeyboardMode } from '@main/assistant/overlay/ports'
import {
  contextInspectionResultSchema,
  foregroundEvidenceResultSchema,
  contextConfigureResultSchema,
  contextReleaseResultSchema,
  contextRestoreResultSchema,
  editableContextCaptureResultSchema,
  fatalErrorSchema,
  initializeResultSchema,
  inputActivitySchema,
  inputCaptureResultSchema,
  inputCommandRequestedSchema,
  inputInterceptionActivateResultSchema,
  inputInterceptionDeactivateResultSchema,
  inputInterceptionDismissedSchema,
  inputObservationResultSchema,
  insertionCaptureResultSchema,
  richContextCaptureResultSchema,
  selectionCaptureResultSchema,
  surfaceActionShortcutSchema,
  surfaceDismissedSchema,
  surfaceHideResultSchema,
  surfaceInputRequestedSchema,
  surfaceShowResultSchema,
  textEditResultSchema,
  type InputActivity,
  type InputCommandRequested,
  type InputInterceptionActivateResult,
  type InputInterceptionDismissed,
  type SurfaceDismissed,
  type SurfaceInputRequested,
  type SurfaceShowResult,
  type ContextRestoreResult,
  type TextEditResult,
} from './protocol'

function helperExecutablePath(): string {
  const executableName = 'local-text-assistant-helper.exe'
  return app.isPackaged
    ? join(process.resourcesPath, 'native', `windows-${process.arch}`, executableName)
    : join(app.getAppPath(), '..', 'helper', 'windows', 'bin', 'Debug', executableName)
}

const restartDelays = [1000, 2000, 5000, 10_000, 30_000] as const

export class NativeHelperClient {
  private state: NativeHelperState = { status: 'starting', errorCode: null }
  private child: ChildProcessWithoutNullStreams | null = null
  private connection: MessageConnection | null = null
  private stopping = false
  private contextCapture: ContextCaptureLimits | null = null
  private transportGeneration = 0
  private restartAttempt = 0
  private restartTimer: NodeJS.Timeout | null = null
  private readonly stateListeners = new Set<(state: NativeHelperState) => void>()
  private readonly dismissListeners = new Set<(dismissed: SurfaceDismissed) => void>()
  private readonly navigationListeners = new Set<(requested: SurfaceInputRequested) => void>()
  private readonly inputActivityListeners = new Set<(activity: InputActivity) => void>()
  private readonly inputCommandListeners = new Set<(requested: InputCommandRequested) => void>()
  private readonly inputDismissListeners = new Set<
    (dismissed: InputInterceptionDismissed) => void
  >()
  private inputInterceptionTransition: Promise<unknown> = Promise.resolve()

  getState(): NativeHelperState {
    return { ...this.state }
  }

  onStateChanged(listener: (state: NativeHelperState) => void): () => void {
    this.stateListeners.add(listener)
    return () => this.stateListeners.delete(listener)
  }

  onSurfaceDismissed(listener: (dismissed: SurfaceDismissed) => void): () => void {
    this.dismissListeners.add(listener)
    return () => this.dismissListeners.delete(listener)
  }

  onSurfaceNavigationRequested(listener: (requested: SurfaceInputRequested) => void): () => void {
    this.navigationListeners.add(listener)
    return () => this.navigationListeners.delete(listener)
  }

  onInputActivity(listener: (activity: InputActivity) => void): () => void {
    this.inputActivityListeners.add(listener)
    return () => this.inputActivityListeners.delete(listener)
  }

  onInputCommandRequested(listener: (requested: InputCommandRequested) => void): () => void {
    this.inputCommandListeners.add(listener)
    return () => this.inputCommandListeners.delete(listener)
  }

  onInputInterceptionDismissed(
    listener: (dismissed: InputInterceptionDismissed) => void,
  ): () => void {
    this.inputDismissListeners.add(listener)
    return () => this.inputDismissListeners.delete(listener)
  }

  async initialize(contextCapture: ContextCaptureLimits): Promise<void> {
    this.contextCapture = { ...contextCapture }
    await this.start(false)
  }

  private async start(restarting: boolean): Promise<void> {
    const contextCapture = this.contextCapture
    if (!contextCapture || this.stopping) {
      return
    }

    this.setState({ status: restarting ? 'restarting' : 'starting', errorCode: null })
    if (process.platform !== 'win32' || (process.arch !== 'x64' && process.arch !== 'arm64')) {
      this.setState({ status: 'disabled', errorCode: 'unsupportedPlatform' })
      return
    }

    const executable = helperExecutablePath()
    if (!existsSync(executable)) {
      this.setState({ status: 'failed', errorCode: 'helperNotFound' })
      return
    }

    try {
      const limit = <T extends number>(value: T): T | null =>
        contextCapture.unlimited ? null : value
      const child = spawn(executable, [], {
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
      })
      const generation = ++this.transportGeneration
      this.child = child
      child.stderr.setEncoding('utf8')
      child.stderr.on('data', (chunk: string) => {
        console.error(`[native-helper] ${chunk.trimEnd()}`)
      })
      child.once('error', (error) => {
        console.error('Native helper process error.', error)
        this.handleUnexpectedClose(generation, 'helperExited')
      })
      child.once('exit', (code, signal) => {
        if (!this.stopping) {
          console.error(`Native helper exited unexpectedly (code=${code}, signal=${signal}).`)
          this.handleUnexpectedClose(generation, 'helperExited')
        }
      })

      const connection = createMessageConnection(
        new StreamMessageReader(child.stdout),
        new StreamMessageWriter(child.stdin),
        {
          error: (message) => console.error(`[native-helper rpc] ${message}`),
          warn: (message) => console.warn(`[native-helper rpc] ${message}`),
          info: (message) => console.info(`[native-helper rpc] ${message}`),
          log: (message) => console.debug(`[native-helper rpc] ${message}`),
        },
      )
      this.connection = connection
      connection.onNotification('surface.dismissRequested', (value: unknown) => {
        const dismissed = surfaceDismissedSchema.parse(value)
        for (const listener of this.dismissListeners) {
          listener(dismissed)
        }
      })
      connection.onNotification('surface.navigationRequested', (value: unknown) => {
        const requested = surfaceInputRequestedSchema.parse(value)
        for (const listener of this.navigationListeners) {
          listener(requested)
        }
      })
      connection.onNotification('inputObservation.activity', (value: unknown) => {
        const activity = inputActivitySchema.parse(value)
        for (const listener of this.inputActivityListeners) {
          listener(activity)
        }
      })
      connection.onNotification('inputInterception.commandRequested', (value: unknown) => {
        const requested = inputCommandRequestedSchema.parse(value)
        for (const listener of this.inputCommandListeners) {
          listener(requested)
        }
      })
      connection.onNotification('inputInterception.dismissed', (value: unknown) => {
        const dismissed = inputInterceptionDismissedSchema.parse(value)
        for (const listener of this.inputDismissListeners) {
          listener(dismissed)
        }
      })
      connection.onNotification('lifecycle.fatal', (value: unknown) => {
        const fatal = fatalErrorSchema.parse(value)
        console.error(`[native-helper fatal] ${fatal.code}: ${fatal.debugMessage}`)
        this.setState({ status: 'failed', errorCode: fatal.code })
      })
      connection.onError((error) => {
        console.error('Native helper JSON-RPC connection error.', error)
      })
      connection.onClose(() => {
        if (!this.stopping) {
          this.handleUnexpectedClose(generation, 'helperExited')
        }
      })
      connection.listen()

      const initializeResult = initializeResultSchema.parse(
        await this.withTimeout(
          connection.sendRequest('lifecycle.initialize', {
            client: {
              name: 'local-text-assistant',
              version: app.getVersion(),
            },
            features: {
              contextCapture: {
                selectedTextLimit: limit(contextCapture.selectedTextLimit),
                inputTextLimit: limit(contextCapture.inputTextLimit),
                surroundingTextLimit: limit(contextCapture.surroundingTextLimit),
                documentTextLimit: limit(contextCapture.documentTextLimit),
                accessibilityTreeNodeLimit: limit(contextCapture.accessibilityTreeNodeLimit),
                accessibilityTreeDepthLimit: limit(contextCapture.accessibilityTreeDepthLimit),
                accessibilityTreeTextLimit: limit(contextCapture.accessibilityTreeTextLimit),
                softTimeoutMs: 2000,
                hardTimeoutMs: 5000,
              },
            },
          }),
          5000,
          'Native helper initialization timed out.',
        ),
      )
      const requiredCapabilities = [
        'contextCapture',
        'foregroundInspection',
        'surface',
        'inputObservation',
        'inputInterception',
        'richContextCapture',
        'textEdit',
      ] as const
      if (
        requiredCapabilities.some(
          (capability) => !initializeResult.capabilities.includes(capability),
        )
      ) {
        throw new Error('Native helper does not provide all required capabilities.')
      }
      this.restartAttempt = 0
      this.setState({ status: 'ready', errorCode: null })
    } catch (error) {
      console.error('Could not initialize the native helper.', error)
      this.setState({ status: 'failed', errorCode: 'helperInitializationFailed' })
      await this.disposeTransport()
      if (restarting) {
        this.scheduleRestart()
      }
    }
  }

  async configureContextCapture(contextCapture: ContextCaptureLimits): Promise<void> {
    this.contextCapture = { ...contextCapture }
    const limit = <T extends number>(value: T): T | null =>
      contextCapture.unlimited ? null : value
    const result = contextConfigureResultSchema.parse(
      await this.sendRequest<unknown>('context.configure', {
        contextCapture: {
          selectedTextLimit: limit(contextCapture.selectedTextLimit),
          inputTextLimit: limit(contextCapture.inputTextLimit),
          surroundingTextLimit: limit(contextCapture.surroundingTextLimit),
          documentTextLimit: limit(contextCapture.documentTextLimit),
          accessibilityTreeNodeLimit: limit(contextCapture.accessibilityTreeNodeLimit),
          accessibilityTreeDepthLimit: limit(contextCapture.accessibilityTreeDepthLimit),
          accessibilityTreeTextLimit: limit(contextCapture.accessibilityTreeTextLimit),
          softTimeoutMs: 2000,
          hardTimeoutMs: 5000,
        },
      }),
    )
    if (!result.configured) {
      throw new Error('The native helper rejected the context capture configuration.')
    }
  }

  async inspectContext(activationId: string): Promise<ContextInspectionResult> {
    const result = await this.sendRequest<unknown>('context.inspect', { activationId })
    return contextInspectionResultSchema.parse(result) as ContextInspectionResult
  }

  async inspectForeground(
    activationId: string,
    includeFocusedDocumentBounds = false,
  ): Promise<ForegroundEvidenceResult> {
    const result = await this.sendRequest<unknown>('context.inspectForeground', {
      activationId,
      includeFocusedDocumentBounds,
    })
    return foregroundEvidenceResultSchema.parse(result) as ForegroundEvidenceResult
  }

  async captureSelection(activationId: string): Promise<SelectionCaptureResult> {
    const result = await this.sendRequest<unknown>('context.captureSelection', { activationId })
    return selectionCaptureResultSchema.parse(result) as SelectionCaptureResult
  }

  async captureInput(activationId: string): Promise<InputCaptureResult> {
    const result = await this.sendRequest<unknown>('context.captureInput', { activationId })
    return inputCaptureResultSchema.parse(result) as InputCaptureResult
  }

  async captureInsertion(activationId: string): Promise<InsertionCaptureResult> {
    const result = await this.sendRequest<unknown>('context.captureInsertion', { activationId })
    return insertionCaptureResultSchema.parse(result) as InsertionCaptureResult
  }

  async captureEditable(activationId: string): Promise<EditableContextCaptureResult> {
    const result = await this.sendRequest<unknown>('context.captureEditable', { activationId })
    return editableContextCaptureResultSchema.parse(result) as EditableContextCaptureResult
  }

  async captureRich(activationId: string): Promise<RichContextCaptureResult> {
    const result = await this.sendRequest<unknown>('context.captureRich', { activationId })
    return richContextCaptureResultSchema.parse(result) as RichContextCaptureResult
  }

  async restoreContext(contextToken: string): Promise<ContextRestoreResult> {
    return contextRestoreResultSchema.parse(
      await this.sendRequest<unknown>('context.restoreTarget', { contextToken }),
    )
  }

  async releaseContext(contextToken: string): Promise<boolean> {
    const result = contextReleaseResultSchema.parse(
      await this.sendRequest<unknown>('context.release', { contextToken }),
    )
    return result.released
  }

  async applyTextEdit(
    contextToken: string,
    operation: 'replaceSelection' | 'replaceInput' | 'insertAtCaret',
    text: string,
  ): Promise<TextEditResult> {
    return textEditResultSchema.parse(
      await this.sendRequest<unknown>('textEdit.apply', { contextToken, operation, text }),
    )
  }

  async startInputObservation(observerId: string): Promise<boolean> {
    const result = inputObservationResultSchema.parse(
      await this.sendRequest<unknown>('inputObservation.start', { observerId }),
    )
    return result.active
  }

  async stopInputObservation(observerId: string): Promise<boolean> {
    const result = inputObservationResultSchema.parse(
      await this.sendRequest<unknown>('inputObservation.stop', { observerId }),
    )
    return result.active
  }

  async activateInputInterception(input: {
    sessionId: string
    contextToken: string
    bindings: Array<{
      shortcut: KeyboardShortcut
      command: string
      suppress: boolean
    }>
    dismissOnOtherKeyboardInput: boolean
    dismissOnPointerInput: boolean
    dismissOnFocusChange: boolean
  }): Promise<InputInterceptionActivateResult> {
    const operation = this.inputInterceptionTransition.then(async () => {
      return inputInterceptionActivateResultSchema.parse(
        await this.sendRequest<unknown>('inputInterception.activate', input),
      )
    })
    this.inputInterceptionTransition = operation.catch(() => undefined)
    return operation
  }

  async deactivateInputInterception(sessionId: string): Promise<boolean> {
    const operation = this.inputInterceptionTransition.then(async () => {
      const result = inputInterceptionDeactivateResultSchema.parse(
        await this.sendRequest<unknown>('inputInterception.deactivate', { sessionId }),
      )
      return result.deactivated
    })
    this.inputInterceptionTransition = operation.catch(() => undefined)
    return operation
  }

  async showSurface(
    surfaceId: string,
    bounds: PhysicalRect,
    keyboardNavigation: boolean,
    keyboardMode: SurfaceKeyboardMode,
    actionShortcuts: SurfaceActionShortcut[],
    allowInputInterception: boolean,
    passThroughEnter: boolean,
  ): Promise<SurfaceShowResult> {
    await this.inputInterceptionTransition
    const result = surfaceShowResultSchema.parse(
      await this.sendRequest<unknown>('surface.show', {
        surfaceId,
        bounds,
        keyboardNavigation,
        keyboardMode,
        allowInputInterception,
        passThroughEnter,
        actionShortcuts: actionShortcuts.map((shortcut) =>
          surfaceActionShortcutSchema.parse(shortcut),
        ),
      }),
    )
    return result
  }

  async hideSurface(surfaceId: string): Promise<boolean> {
    const result = surfaceHideResultSchema.parse(
      await this.sendRequest<unknown>('surface.hide', { surfaceId }),
    )
    return result.hidden
  }

  reportIntegrationError(errorCode: string): void {
    this.setState({ status: 'failed', errorCode })
  }

  clearIntegrationError(errorCode: string): void {
    if (this.state.errorCode === errorCode && this.connection) {
      this.setState({ status: 'ready', errorCode: null })
    }
  }

  async shutdown(): Promise<void> {
    if (this.stopping) {
      return
    }
    this.stopping = true
    if (this.restartTimer) {
      clearTimeout(this.restartTimer)
      this.restartTimer = null
    }
    this.transportGeneration += 1
    const child = this.child
    const connection = this.connection

    if (connection) {
      try {
        await this.withTimeout(
          connection.sendRequest('lifecycle.shutdown'),
          2000,
          'Native helper shutdown timed out.',
        )
      } catch (error) {
        console.error('Native helper shutdown request failed.', error)
      }
      connection.dispose()
      child?.stdin.end()
    }

    if (child && child.exitCode === null) {
      const exited = once(child, 'exit').then(() => true)
      const timedOut = new Promise<false>((resolve) => {
        setTimeout(() => resolve(false), 3000)
      })
      if (!(await Promise.race([exited, timedOut]))) {
        child.kill()
      }
    }
    this.connection = null
    this.child = null
  }

  private sendRequest<T>(method: string, parameter?: unknown): Promise<T> {
    if (!this.connection) {
      return Promise.reject(new Error('Native helper is not connected.'))
    }
    return this.connection.sendRequest<T>(method, parameter)
  }

  private setState(state: NativeHelperState): void {
    if (this.state.status === state.status && this.state.errorCode === state.errorCode) {
      return
    }
    this.state = state
    for (const listener of this.stateListeners) {
      listener(this.getState())
    }
  }

  private handleUnexpectedClose(generation: number, errorCode: string): void {
    if (this.stopping || generation !== this.transportGeneration) {
      return
    }

    this.transportGeneration += 1
    const connection = this.connection
    const child = this.child
    this.connection = null
    this.child = null
    connection?.dispose()
    child?.stdin.end()
    if (child && child.exitCode === null) {
      child.kill()
    }
    const failure =
      this.state.status === 'failed' && this.state.errorCode ? this.state.errorCode : errorCode
    this.setState({ status: 'failed', errorCode: failure })
    this.scheduleRestart()
  }

  private scheduleRestart(): void {
    if (this.stopping || this.restartTimer || !this.contextCapture) {
      return
    }

    const delay = restartDelays[Math.min(this.restartAttempt, restartDelays.length - 1)]
    this.restartAttempt += 1
    this.restartTimer = setTimeout(() => {
      this.restartTimer = null
      void this.start(true)
    }, delay)
  }

  private async disposeTransport(): Promise<void> {
    this.transportGeneration += 1
    const connection = this.connection
    const child = this.child
    this.connection = null
    this.child = null
    connection?.dispose()
    child?.stdin.end()
    if (child && child.exitCode === null) {
      child.kill()
    }
  }

  private async withTimeout<T>(
    promise: Promise<T>,
    timeoutMs: number,
    message: string,
  ): Promise<T> {
    let timer: NodeJS.Timeout | undefined
    try {
      return await Promise.race([
        promise,
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error(message)), timeoutMs)
        }),
      ])
    } finally {
      if (timer) {
        clearTimeout(timer)
      }
    }
  }
}
