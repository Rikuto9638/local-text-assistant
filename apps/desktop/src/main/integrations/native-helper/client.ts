import { app } from 'electron'
import { existsSync } from 'node:fs'
import { once } from 'node:events'
import { join } from 'node:path'
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import {
  createMessageConnection,
  StreamMessageReader,
  StreamMessageWriter,
  type MessageConnection,
} from 'vscode-jsonrpc/node'

import type {
  ContextInspectionResult,
  InputCaptureResult,
  InsertionCaptureResult,
  PhysicalRect,
  SelectionCaptureResult,
} from '@shared/contracts/context'
import type { NativeHelperState } from '@shared/contracts/native-helper'
import type { SurfaceActionShortcut } from '@shared/contracts/surface'
import {
  contextInspectionResultSchema,
  fatalErrorSchema,
  initializeResultSchema,
  inputCaptureResultSchema,
  insertionCaptureResultSchema,
  selectionCaptureResultSchema,
  surfaceActionShortcutSchema,
  surfaceDismissedSchema,
  surfaceHideResultSchema,
  surfaceNavigationRequestedSchema,
  surfaceShowResultSchema,
  type SurfaceDismissed,
  type SurfaceNavigationRequested,
} from './protocol'

function helperExecutablePath(): string {
  const executableName = 'local-text-assistant-helper.exe'
  return app.isPackaged
    ? join(process.resourcesPath, 'native', 'windows-x64', executableName)
    : join(app.getAppPath(), '..', 'helper', 'windows', 'bin', 'Debug', executableName)
}

export class NativeHelperClient {
  private state: NativeHelperState = { status: 'starting', errorCode: null }
  private child: ChildProcessWithoutNullStreams | null = null
  private connection: MessageConnection | null = null
  private stopping = false
  private readonly stateListeners = new Set<(state: NativeHelperState) => void>()
  private readonly dismissListeners = new Set<(dismissed: SurfaceDismissed) => void>()
  private readonly navigationListeners = new Set<(requested: SurfaceNavigationRequested) => void>()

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

  onSurfaceNavigationRequested(
    listener: (requested: SurfaceNavigationRequested) => void,
  ): () => void {
    this.navigationListeners.add(listener)
    return () => this.navigationListeners.delete(listener)
  }

  async initialize(): Promise<void> {
    this.setState({ status: 'starting', errorCode: null })
    if (process.platform !== 'win32' || process.arch !== 'x64') {
      this.setState({ status: 'disabled', errorCode: 'unsupportedPlatform' })
      return
    }

    const executable = helperExecutablePath()
    if (!existsSync(executable)) {
      this.setState({ status: 'failed', errorCode: 'helperNotFound' })
      return
    }

    try {
      const child = spawn(executable, [], {
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
      })
      this.child = child
      child.stderr.setEncoding('utf8')
      child.stderr.on('data', (chunk: string) => {
        console.error(`[native-helper] ${chunk.trimEnd()}`)
      })
      child.once('error', (error) => {
        console.error('Native helper process error.', error)
        this.handleUnexpectedClose('helperExited')
      })
      child.once('exit', (code, signal) => {
        if (!this.stopping) {
          console.error(`Native helper exited unexpectedly (code=${code}, signal=${signal}).`)
          this.handleUnexpectedClose('helperExited')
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
        const requested = surfaceNavigationRequestedSchema.parse(value)
        for (const listener of this.navigationListeners) {
          listener(requested)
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
          this.handleUnexpectedClose('helperExited')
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
                selectedTextLimit: 32768,
                inputTextLimit: 32768,
                surroundingTextLimit: 2048,
                softTimeoutMs: 2000,
                hardTimeoutMs: 5000,
              },
            },
          }),
          5000,
          'Native helper initialization timed out.',
        ),
      )
      const requiredCapabilities = ['contextCapture', 'surface'] as const
      if (
        requiredCapabilities.some(
          (capability) => !initializeResult.capabilities.includes(capability),
        )
      ) {
        throw new Error('Native helper does not provide all required capabilities.')
      }
      this.setState({ status: 'ready', errorCode: null })
    } catch (error) {
      console.error('Could not initialize the native helper.', error)
      this.setState({ status: 'failed', errorCode: 'helperInitializationFailed' })
      await this.disposeTransport()
    }
  }

  async inspectContext(activationId: string): Promise<ContextInspectionResult> {
    const result = await this.sendRequest<unknown>('context.inspect', { activationId })
    return contextInspectionResultSchema.parse(result) as ContextInspectionResult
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

  async showSurface(
    surfaceId: string,
    bounds: PhysicalRect,
    keyboardNavigation: boolean,
    actionShortcuts: SurfaceActionShortcut[],
  ): Promise<boolean> {
    const result = surfaceShowResultSchema.parse(
      await this.sendRequest<unknown>('surface.show', {
        surfaceId,
        bounds,
        keyboardNavigation,
        actionShortcuts: actionShortcuts.map((shortcut) =>
          surfaceActionShortcutSchema.parse(shortcut),
        ),
      }),
    )
    if (!result.shown) {
      console.error(
        `Native helper could not activate surface ${surfaceId}: ${result.error?.debugMessage ?? 'unknown error'}`,
      )
      this.setState({
        status: 'failed',
        errorCode: result.error?.code ?? 'hookInstallFailed',
      })
    }
    return result.shown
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

  private handleUnexpectedClose(errorCode: string): void {
    this.connection?.dispose()
    this.connection = null
    this.child = null
    this.setState({ status: 'failed', errorCode })
  }

  private async disposeTransport(): Promise<void> {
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
