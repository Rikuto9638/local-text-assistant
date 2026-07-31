import {
  browserProviderCapabilities,
  browserProviderHealthParamsSchema,
  browserPageProbeParamsSchema,
  browserContextInspectParamsSchema,
  browserProviderIdentitySchema,
  browserProviderHeartbeatIntervalMs,
  browserProviderMaxMessageBytes,
  browserProviderMethods,
  browserProviderPortSchema,
  browserProviderProtocolVersion,
  browserProviderTransportSchemaVersion,
  browserProviderWelcomeMessageSchema,
  browserPageCaptureParamsSchema,
  browserPageContextSchemaName,
  browserPageContextSchemaVersion,
  browserCaptureChunkParamsSchema,
  browserEditApplyParamsSchema,
  browserEditPrepareParamsSchema,
  browserEditReleaseParamsSchema,
  browserInputInterceptActivateParamsSchema,
  browserInputInterceptDeactivateParamsSchema,
  browserInputObserveParamsSchema,
  createBrowserProviderUrl,
  getDefaultBrowserProviderPort,
  parseBrowserProviderEnvelope,
  type BrowserContext,
  type BrowserFamily,
  type BrowserProviderEnvelope,
} from '@local-text-assistant/protocols/providers/browser'
import type { DiagnosticCommand, DiagnosticSnapshot } from '@/diagnostics'
import { probeActivePage } from '@/background/page-probe'
import { inspectContext } from '@/background/context-inspect'
import { captureContext } from '@/background/page-capture'
import { ContextTransferStore } from '@/background/transfer'
import { BrowserEditStore } from '@/background/edit'
import { BrowserInputStore } from '@/background/input'

const portStorageKey = 'browserExtensionPort'
const instanceIdStorageKeys = {
  regular: 'browserExtensionInstanceId.regular',
  incognito: 'browserExtensionInstanceId.incognito',
} as const
const diagnosticPortName = 'browser-extension-diagnostics'
const reconnectAlarmName = 'browser-extension-reconnect'
const handshakeTimeoutMs = 5_000
const reconnectDelays = [1_000, 2_000, 5_000, 10_000, 30_000] as const

function detectBrowserVersion(family: BrowserFamily): string {
  const expression = family === 'firefox' ? /Firefox\/([^\s]+)/ : /(?:Edg|Chrome)\/([^\s]+)/
  const version = expression.exec(navigator.userAgent)?.[1]
  if (!version) {
    throw new Error('Could not determine the browser version.')
  }
  return version
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export class DesktopConnection {
  private readonly diagnosticPorts = new Set<Browser.runtime.Port>()
  private socket: WebSocket | null = null
  private heartbeat: ReturnType<typeof setInterval> | null = null
  private handshakeTimeout: ReturnType<typeof setTimeout> | null = null
  private reconnectTimeout: ReturnType<typeof setTimeout> | null = null
  private pendingPingId: string | null = null
  private generation = 0
  private started = false
  private snapshot!: DiagnosticSnapshot
  private readonly pageTransfers = new ContextTransferStore()
  private readonly edits = new BrowserEditStore()
  private readonly inputs = new BrowserInputStore(this.edits, (method, params) => {
    this.send({ type: 'event', eventId: crypto.randomUUID(), method, params })
  })

  async start(): Promise<void> {
    if (this.started) {
      return
    }
    this.started = true

    browser.runtime.onConnect.addListener((port) => {
      if (port.name !== diagnosticPortName) {
        return
      }
      this.diagnosticPorts.add(port)
      if (this.snapshot) {
        port.postMessage(this.snapshot)
      }
      port.onMessage.addListener((message: DiagnosticCommand) => {
        void this.handleCommand(message)
      })
      port.onDisconnect.addListener(() => this.diagnosticPorts.delete(port))
    })
    browser.runtime.onMessage.addListener((message, sender) => {
      this.inputs.handleContentMessage(message, sender)
    })
    browser.alarms.onAlarm.addListener((alarm) => {
      if (alarm.name === reconnectAlarmName) {
        this.connect()
      }
    })

    const family: BrowserFamily = import.meta.env.BROWSER === 'firefox' ? 'firefox' : 'chromium'
    const context: BrowserContext = browser.extension.inIncognitoContext ? 'incognito' : 'regular'
    const stored = await browser.storage.local.get([portStorageKey, instanceIdStorageKeys[context]])
    const storedPort = browserProviderPortSchema.safeParse(stored[portStorageKey])
    const port = storedPort.success
      ? storedPort.data
      : getDefaultBrowserProviderPort(import.meta.env.DEV)
    const storedInstanceId = stored[instanceIdStorageKeys[context]]
    const parsedInstanceId =
      browserProviderIdentitySchema.shape.instanceId.safeParse(storedInstanceId)
    const instanceId = parsedInstanceId.success ? parsedInstanceId.data : crypto.randomUUID()
    if (!parsedInstanceId.success) {
      await browser.storage.local.set({ [instanceIdStorageKeys[context]]: instanceId })
    }

    this.snapshot = {
      state: 'disconnected',
      browserFamily: family,
      context,
      instanceId,
      sessionId: crypto.randomUUID(),
      connectionId: null,
      protocolVersion: browserProviderProtocolVersion,
      supportedFeatures: [
        browserProviderCapabilities.health,
        browserProviderCapabilities.probePage,
        browserProviderCapabilities.inspectContext,
        browserProviderCapabilities.provideGeometry,
        browserProviderCapabilities.captureContext,
        browserProviderCapabilities.editContext,
        browserProviderCapabilities.captureCompletion,
        browserProviderCapabilities.observeInput,
        browserProviderCapabilities.interceptInput,
      ],
      port,
      address: `127.0.0.1:${port}`,
      reconnectAttempt: 0,
      reconnectInMs: null,
      lastError: null,
    }

    this.updateSnapshot({})
    this.connect()
  }

  private connect(): void {
    const generation = ++this.generation
    this.pageTransfers.clear()
    this.inputs.clear()
    this.edits.clear()
    this.clearConnectionTimers()
    void browser.alarms.clear(reconnectAlarmName)
    this.updateSnapshot({
      state: 'connecting',
      connectionId: null,
      reconnectInMs: null,
      lastError: null,
    })

    const socket = new WebSocket(createBrowserProviderUrl(this.snapshot.port))
    this.socket = socket

    socket.addEventListener('open', () => {
      if (generation !== this.generation) {
        return
      }
      this.updateSnapshot({ state: 'handshaking' })
      try {
        this.send({
          type: 'hello',
          protocolVersion: browserProviderProtocolVersion,
          transportSchemaVersion: browserProviderTransportSchemaVersion,
          identity: {
            providerKind: 'browser-page',
            instanceId: this.snapshot.instanceId,
            sessionId: this.snapshot.sessionId,
            browser: {
              family: this.snapshot.browserFamily,
              version: detectBrowserVersion(this.snapshot.browserFamily),
            },
            context: this.snapshot.context,
            schemas: [
              { name: browserPageContextSchemaName, version: browserPageContextSchemaVersion },
            ],
            capabilities: [
              browserProviderCapabilities.health,
              browserProviderCapabilities.probePage,
              browserProviderCapabilities.inspectContext,
              browserProviderCapabilities.provideGeometry,
              browserProviderCapabilities.captureContext,
              browserProviderCapabilities.editContext,
              browserProviderCapabilities.captureCompletion,
              browserProviderCapabilities.observeInput,
              browserProviderCapabilities.interceptInput,
            ],
          },
        })
      } catch (error) {
        this.updateSnapshot({ state: 'error', lastError: errorMessage(error) })
        socket.close(1011, 'Could not identify the browser.')
        return
      }
      this.handshakeTimeout = setTimeout(() => {
        socket.close(1002, 'The desktop application did not complete the handshake.')
      }, handshakeTimeoutMs)
    })

    socket.addEventListener('message', (event) => {
      if (generation !== this.generation) {
        return
      }
      if (typeof event.data !== 'string') {
        socket.close(1003, 'Binary messages are not supported.')
        return
      }
      if (new TextEncoder().encode(event.data).byteLength > browserProviderMaxMessageBytes) {
        socket.close(1009, 'The message exceeds the size limit.')
        return
      }

      let input: unknown
      try {
        input = JSON.parse(event.data)
      } catch {
        socket.close(1002, 'The message is not valid JSON.')
        return
      }

      if (this.snapshot.state === 'handshaking') {
        const welcome = browserProviderWelcomeMessageSchema.safeParse(input)
        if (!welcome.success) {
          socket.close(1002, 'The desktop application returned an invalid welcome message.')
          return
        }
        this.clearHandshakeTimeout()
        this.updateSnapshot({
          state: 'connected',
          connectionId: welcome.data.connectionId,
          reconnectAttempt: 0,
          reconnectInMs: null,
          lastError: null,
        })
        this.startHeartbeat()
        return
      }

      let message: BrowserProviderEnvelope
      try {
        message = parseBrowserProviderEnvelope(input)
      } catch {
        socket.close(1002, 'The protocol message is malformed.')
        return
      }
      void this.handleMessage(message)
    })

    socket.addEventListener('close', (event) => {
      if (generation !== this.generation) {
        return
      }
      this.socket = null
      this.inputs.clear()
      this.edits.clear()
      this.clearConnectionTimers()
      const reason = event.reason || `Connection closed with code ${event.code}.`
      this.updateSnapshot({
        state: event.code === 1000 || event.code === 1001 ? 'disconnected' : 'error',
        connectionId: null,
        lastError: reason,
      })
      this.scheduleReconnect()
    })

    socket.addEventListener('error', () => {
      if (generation === this.generation) {
        this.updateSnapshot({
          state: 'error',
          lastError: 'Could not connect to the desktop application.',
        })
      }
    })
  }

  private async handleMessage(message: BrowserProviderEnvelope): Promise<void> {
    if (message.type === 'pong') {
      if (message.pingId !== this.pendingPingId) {
        this.socket?.close(1002, 'The heartbeat response does not match.')
        return
      }
      this.pendingPingId = null
      return
    }
    if (message.type === 'ping') {
      this.send({ type: 'pong', pingId: message.pingId })
      return
    }
    if (message.type === 'request') {
      if (message.method === browserProviderCapabilities.health) {
        const params = browserProviderHealthParamsSchema.safeParse(message.params)
        if (!params.success) {
          this.send({
            type: 'response',
            requestId: message.requestId,
            ok: false,
            error: {
              code: 'invalid-params',
              message: 'The health request parameters are invalid.',
            },
          })
          return
        }
        this.send({
          type: 'response',
          requestId: message.requestId,
          ok: true,
          result: {
            status: 'ok',
            sessionId: this.snapshot.sessionId,
          },
        })
        return
      }

      if (message.method === browserProviderCapabilities.probePage) {
        const params = browserPageProbeParamsSchema.safeParse(message.params)
        if (!params.success) {
          this.send({
            type: 'response',
            requestId: message.requestId,
            ok: false,
            error: {
              code: 'invalid-params',
              message: 'The page probe parameters are invalid.',
            },
          })
          return
        }
        try {
          const result = await probeActivePage(
            params.data,
            this.snapshot.sessionId,
            this.snapshot.browserFamily,
          )
          this.send({
            type: 'response',
            requestId: message.requestId,
            ok: true,
            result,
          })
        } catch (error) {
          this.send({
            type: 'response',
            requestId: message.requestId,
            ok: false,
            error: {
              code: 'request-failed',
              message: errorMessage(error),
            },
          })
        }
        return
      }

      if (message.method === browserProviderMethods.inspectContext) {
        const params = browserContextInspectParamsSchema.safeParse(message.params)
        if (!params.success) {
          this.send({
            type: 'response',
            requestId: message.requestId,
            ok: false,
            error: {
              code: 'invalid-params',
              message: 'The browser context inspection parameters are invalid.',
            },
          })
          return
        }
        try {
          const result = await inspectContext(params.data, this.snapshot.sessionId)
          this.send({
            type: 'response',
            requestId: message.requestId,
            ok: true,
            result,
          })
        } catch (error) {
          this.send({
            type: 'response',
            requestId: message.requestId,
            ok: false,
            error: {
              code: 'request-failed',
              message: errorMessage(error),
            },
          })
        }
        return
      }

      if (message.method === browserProviderMethods.captureContext) {
        const params = browserPageCaptureParamsSchema.safeParse(message.params)
        if (!params.success) {
          this.send({
            type: 'response',
            requestId: message.requestId,
            ok: false,
            error: {
              code: 'invalid-params',
              message: 'The browser capture parameters are invalid.',
            },
          })
          return
        }
        try {
          const context = await captureContext(params.data, this.snapshot.sessionId)
          this.send({
            type: 'response',
            requestId: message.requestId,
            ok: true,
            result: await this.pageTransfers.create(context),
          })
        } catch (error) {
          this.send({
            type: 'response',
            requestId: message.requestId,
            ok: false,
            error: { code: 'request-failed', message: errorMessage(error) },
          })
        }
        return
      }

      if (message.method === browserProviderMethods.captureChunk) {
        const params = browserCaptureChunkParamsSchema.safeParse(message.params)
        if (!params.success) {
          this.send({
            type: 'response',
            requestId: message.requestId,
            ok: false,
            error: { code: 'invalid-params', message: 'The browser chunk parameters are invalid.' },
          })
          return
        }
        try {
          this.send({
            type: 'response',
            requestId: message.requestId,
            ok: true,
            result: this.pageTransfers.read(params.data.transferId, params.data.index),
          })
        } catch (error) {
          this.send({
            type: 'response',
            requestId: message.requestId,
            ok: false,
            error: { code: 'request-failed', message: errorMessage(error) },
          })
        }
        return
      }

      if (message.method === browserProviderMethods.prepareEdit) {
        const params = browserEditPrepareParamsSchema.safeParse(message.params)
        if (!params.success) {
          this.send({
            type: 'response',
            requestId: message.requestId,
            ok: false,
            error: { code: 'invalid-params', message: 'The edit target parameters are invalid.' },
          })
          return
        }
        try {
          this.send({
            type: 'response',
            requestId: message.requestId,
            ok: true,
            result: await this.edits.prepare(params.data),
          })
        } catch (error) {
          this.send({
            type: 'response',
            requestId: message.requestId,
            ok: false,
            error: { code: 'request-failed', message: errorMessage(error) },
          })
        }
        return
      }

      if (message.method === browserProviderMethods.applyEdit) {
        const params = browserEditApplyParamsSchema.safeParse(message.params)
        if (!params.success) {
          this.send({
            type: 'response',
            requestId: message.requestId,
            ok: false,
            error: { code: 'invalid-params', message: 'The browser edit is invalid.' },
          })
          return
        }
        this.send({
          type: 'response',
          requestId: message.requestId,
          ok: true,
          result: await this.edits.apply(params.data),
        })
        return
      }

      if (message.method === browserProviderMethods.releaseEdit) {
        const params = browserEditReleaseParamsSchema.safeParse(message.params)
        if (!params.success) {
          this.send({
            type: 'response',
            requestId: message.requestId,
            ok: false,
            error: { code: 'invalid-params', message: 'The edit token is invalid.' },
          })
          return
        }
        this.send({
          type: 'response',
          requestId: message.requestId,
          ok: true,
          result: await this.edits.release(params.data.targetToken),
        })
        return
      }

      if (message.method === browserProviderMethods.startInputObservation) {
        const params = browserInputObserveParamsSchema.safeParse(message.params)
        if (!params.success) {
          this.send({
            type: 'response',
            requestId: message.requestId,
            ok: false,
            error: { code: 'invalid-params', message: 'The input observer is invalid.' },
          })
          return
        }
        this.send({
          type: 'response',
          requestId: message.requestId,
          ok: true,
          result: { started: this.inputs.startObservation(params.data.observerId) },
        })
        return
      }

      if (message.method === browserProviderMethods.stopInputObservation) {
        const params = browserInputObserveParamsSchema.safeParse(message.params)
        if (!params.success) {
          this.send({
            type: 'response',
            requestId: message.requestId,
            ok: false,
            error: { code: 'invalid-params', message: 'The input observer is invalid.' },
          })
          return
        }
        this.send({
          type: 'response',
          requestId: message.requestId,
          ok: true,
          result: { stopped: this.inputs.stopObservation(params.data.observerId) },
        })
        return
      }

      if (message.method === browserProviderMethods.activateInputInterception) {
        const params = browserInputInterceptActivateParamsSchema.safeParse(message.params)
        if (!params.success) {
          this.send({
            type: 'response',
            requestId: message.requestId,
            ok: false,
            error: { code: 'invalid-params', message: 'The input interception is invalid.' },
          })
          return
        }
        try {
          this.send({
            type: 'response',
            requestId: message.requestId,
            ok: true,
            result: { active: await this.inputs.activateInterception(params.data) },
          })
        } catch (error) {
          this.send({
            type: 'response',
            requestId: message.requestId,
            ok: false,
            error: { code: 'request-failed', message: errorMessage(error) },
          })
        }
        return
      }

      if (message.method === browserProviderMethods.deactivateInputInterception) {
        const params = browserInputInterceptDeactivateParamsSchema.safeParse(message.params)
        if (!params.success) {
          this.send({
            type: 'response',
            requestId: message.requestId,
            ok: false,
            error: { code: 'invalid-params', message: 'The input interception is invalid.' },
          })
          return
        }
        this.send({
          type: 'response',
          requestId: message.requestId,
          ok: true,
          result: { deactivated: await this.inputs.deactivateInterception(params.data.sessionId) },
        })
        return
      }

      this.send({
        type: 'response',
        requestId: message.requestId,
        ok: false,
        error: {
          code: 'method-not-found',
          message: 'The requested method is not supported.',
        },
      })
      return
    }

    this.socket?.close(1002, 'The message is not valid in this connection state.')
  }

  private startHeartbeat(): void {
    this.heartbeat = setInterval(() => {
      if (this.pendingPingId) {
        this.socket?.close(1011, 'The desktop application stopped responding.')
        return
      }
      this.pendingPingId = crypto.randomUUID()
      this.send({ type: 'ping', pingId: this.pendingPingId })
    }, browserProviderHeartbeatIntervalMs)
  }

  private scheduleReconnect(): void {
    const attempt = this.snapshot.reconnectAttempt + 1
    const delay = reconnectDelays.at(Math.min(attempt - 1, reconnectDelays.length - 1))!
    this.updateSnapshot({ reconnectAttempt: attempt, reconnectInMs: delay })
    browser.alarms.create(reconnectAlarmName, { when: Date.now() + delay })
    this.reconnectTimeout = setTimeout(() => this.connect(), delay)
  }

  private async handleCommand(command: DiagnosticCommand): Promise<void> {
    if (!this.snapshot) {
      return
    }
    try {
      const port =
        command.type === 'reset-port'
          ? getDefaultBrowserProviderPort(import.meta.env.DEV)
          : browserProviderPortSchema.parse(command.port)
      if (command.type === 'reset-port') {
        await browser.storage.local.remove(portStorageKey)
      } else {
        await browser.storage.local.set({ [portStorageKey]: port })
      }
      const portChanged = port !== this.snapshot.port
      if (!portChanged && this.snapshot.state === 'connected') {
        this.updateSnapshot({})
        return
      }
      this.updateSnapshot({
        port,
        address: `127.0.0.1:${port}`,
        reconnectAttempt: 0,
        reconnectInMs: null,
        lastError: null,
      })
      this.socket?.close(
        1000,
        portChanged ? 'Connection port changed.' : 'Connection retry requested.',
      )
      this.connect()
    } catch (error) {
      this.updateSnapshot({ lastError: errorMessage(error) })
    }
  }

  private send(message: BrowserProviderEnvelope): void {
    if (this.socket?.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(message))
    }
  }

  private updateSnapshot(patch: Partial<DiagnosticSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...patch }
    for (const port of this.diagnosticPorts) {
      port.postMessage(this.snapshot)
    }
  }

  private clearHandshakeTimeout(): void {
    if (this.handshakeTimeout) {
      clearTimeout(this.handshakeTimeout)
      this.handshakeTimeout = null
    }
  }

  private clearConnectionTimers(): void {
    this.clearHandshakeTimeout()
    if (this.heartbeat) {
      clearInterval(this.heartbeat)
      this.heartbeat = null
    }
    if (this.reconnectTimeout) {
      clearTimeout(this.reconnectTimeout)
      this.reconnectTimeout = null
    }
    this.pendingPingId = null
  }
}
