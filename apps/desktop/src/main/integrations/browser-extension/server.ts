import { randomUUID } from 'node:crypto'
import type { IncomingMessage } from 'node:http'
import {
  browserProviderCapabilities,
  browserProviderHealthResultSchema,
  browserProviderHelloMessageSchema,
  browserProviderHeartbeatIntervalMs,
  browserProviderHost,
  browserProviderMaxMessageBytes,
  browserProviderMethods,
  browserProviderPath,
  browserProviderPortSchema,
  browserProviderProtocolVersion,
  browserProviderTransportSchemaVersion,
  browserPageContextSchemaName,
  browserPageContextSchemaVersion,
  getDefaultBrowserProviderPort,
  parseBrowserProviderEnvelope,
  type BrowserProviderIdentity,
  type BrowserProviderResponseMessage,
} from '@local-text-assistant/protocols/providers/browser'
import type { ProviderRegistry } from '@main/assistant/providers/registry'
import type { SettingsService } from '@main/settings/service'
import type { PersistedSettings } from '@shared/contracts/settings'
import { WebSocket, WebSocketServer, type RawData } from 'ws'
import { BrowserProvider } from './provider'

const handshakeTimeoutMs = 5_000
const requestTimeoutMs = 5_000

type PendingRequest = {
  resolve(response: BrowserProviderResponseMessage): void
  reject(error: Error): void
  timeout: ReturnType<typeof setTimeout>
}

type BrowserConnection = {
  socket: WebSocket
  endpointId: string
  connectionId: string
  identity: BrowserProviderIdentity
  pendingRequests: Map<string, PendingRequest>
  unregisterProvider: (() => void) | null
  provider: BrowserProvider | null
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function parseTextMessage(data: RawData): unknown {
  return JSON.parse(data.toString())
}

export class BrowserExtensionServer {
  private server: WebSocketServer | null = null
  private readonly connections = new Map<string, BrowserConnection>()
  private port: number

  constructor(
    private readonly settings: SettingsService,
    private readonly development: boolean,
    private readonly providerRegistry: ProviderRegistry,
  ) {
    const configuredPort = settings.getSnapshot().browserExtension.port
    this.port = configuredPort ?? getDefaultBrowserProviderPort(development)
  }

  getDefaultPort(): number {
    return getDefaultBrowserProviderPort(this.development)
  }

  async start(): Promise<void> {
    if (this.server) {
      return
    }

    try {
      this.server = await this.createServer(this.port)
    } catch (error) {
      console.error('Could not start browser extension connections.', error)
    }
  }

  async setPort(configuredPort: number | null): Promise<PersistedSettings> {
    const validatedPort =
      configuredPort === null ? null : browserProviderPortSchema.parse(configuredPort)
    const port = validatedPort ?? getDefaultBrowserProviderPort(this.development)

    if (port === this.port && this.server) {
      return this.settings.setBrowserExtensionPort(validatedPort)
    }

    const replacement = await this.createServer(port)
    try {
      const settings = await this.settings.setBrowserExtensionPort(validatedPort)
      const previous = this.server
      this.server = replacement
      this.port = port
      if (previous) {
        await this.closeServer(previous, 1012, 'Browser extension connection port changed.')
      }
      return settings
    } catch (error) {
      await this.closeServer(replacement, 1011, 'Could not save the connection port.')
      throw error
    }
  }

  async stop(): Promise<void> {
    const server = this.server
    this.server = null
    if (server) {
      await this.closeServer(server, 1001, 'Desktop application is shutting down.')
    }
  }

  private createServer(port: number): Promise<WebSocketServer> {
    return new Promise((resolve, reject) => {
      const server = new WebSocketServer({
        host: browserProviderHost,
        port,
        path: browserProviderPath,
        maxPayload: browserProviderMaxMessageBytes,
        perMessageDeflate: false,
      })

      const onError = (error: Error): void => {
        server.off('listening', onListening)
        reject(error)
      }
      const onListening = (): void => {
        server.off('error', onError)
        server.on('error', (error) => {
          console.error('The browser extension WebSocket server failed.', error)
        })
        server.on('connection', (socket, request) => this.acceptConnection(socket, request))
        resolve(server)
      }

      server.once('error', onError)
      server.once('listening', onListening)
    })
  }

  private acceptConnection(socket: WebSocket, request: IncomingMessage): void {
    if (request.socket.remoteAddress !== browserProviderHost) {
      socket.close(1008, 'Only loopback connections are accepted.')
      return
    }

    let connection: BrowserConnection | null = null
    const handshakeTimeout = setTimeout(() => {
      socket.close(1002, 'A hello message was not received in time.')
    }, handshakeTimeoutMs)

    socket.on('message', (data, isBinary) => {
      if (isBinary) {
        socket.close(1003, 'Binary messages are not supported.')
        return
      }

      let input: unknown
      try {
        input = parseTextMessage(data)
      } catch {
        socket.close(1002, 'The message is not valid JSON.')
        return
      }

      if (!connection) {
        const parsed = browserProviderHelloMessageSchema.safeParse(input)
        if (!parsed.success) {
          socket.close(1002, 'The first message must be a compatible hello message.')
          return
        }

        clearTimeout(handshakeTimeout)
        connection = {
          socket,
          endpointId: randomUUID(),
          connectionId: randomUUID(),
          identity: parsed.data.identity,
          pendingRequests: new Map(),
          unregisterProvider: null,
          provider: null,
        }
        this.connections.set(connection.connectionId, connection)
        this.send(socket, {
          type: 'welcome',
          protocolVersion: browserProviderProtocolVersion,
          transportSchemaVersion: browserProviderTransportSchemaVersion,
          endpointId: connection.endpointId,
          connectionId: connection.connectionId,
          heartbeatIntervalMs: browserProviderHeartbeatIntervalMs,
          maxMessageBytes: browserProviderMaxMessageBytes,
        })
        void this.verifyHealth(connection)
        return
      }

      this.handleMessage(connection, input)
    })

    socket.on('close', () => {
      clearTimeout(handshakeTimeout)
      if (!connection) {
        return
      }
      this.connections.delete(connection.connectionId)
      connection.unregisterProvider?.()
      connection.unregisterProvider = null
      for (const pending of connection.pendingRequests.values()) {
        clearTimeout(pending.timeout)
        pending.reject(new Error('The browser extension disconnected.'))
      }
      connection.pendingRequests.clear()
    })

    socket.on('error', (error) => {
      console.error('A browser extension WebSocket connection failed.', error)
    })
  }

  private handleMessage(connection: BrowserConnection, input: unknown): void {
    let message
    try {
      message = parseBrowserProviderEnvelope(input)
    } catch {
      connection.socket.close(1002, 'The protocol message is malformed.')
      return
    }

    if (message.type === 'ping') {
      this.send(connection.socket, { type: 'pong', pingId: message.pingId })
      return
    }
    if (message.type === 'response') {
      const pending = connection.pendingRequests.get(message.requestId)
      if (!pending) {
        connection.socket.close(1002, 'The response does not match an active request.')
        return
      }
      connection.pendingRequests.delete(message.requestId)
      clearTimeout(pending.timeout)
      pending.resolve(message)
      return
    }
    if (message.type === 'event') {
      try {
        if (!connection.provider?.handleEvent(message)) {
          connection.socket.close(1002, 'The browser extension event is not supported.')
        }
      } catch {
        connection.socket.close(1002, 'The browser extension event is malformed.')
      }
      return
    }

    connection.socket.close(1002, 'The message is not valid in this connection state.')
  }

  private async verifyHealth(connection: BrowserConnection): Promise<void> {
    try {
      if (!connection.identity.capabilities.includes(browserProviderCapabilities.health)) {
        throw new Error('The browser extension did not declare health support.')
      }
      if (
        connection.identity.capabilities.includes(browserProviderCapabilities.captureContext) &&
        !connection.identity.schemas.some(
          (schema) =>
            schema.name === browserPageContextSchemaName &&
            schema.version === browserPageContextSchemaVersion,
        )
      ) {
        throw new Error('The browser extension page context schema is incompatible.')
      }
      const response = await this.request(connection, browserProviderCapabilities.health, {})
      if (!response.ok) {
        throw new Error(response.error.message)
      }
      const result = browserProviderHealthResultSchema.parse(response.result)
      if (result.sessionId !== connection.identity.sessionId) {
        throw new Error('The health response session does not match the hello message.')
      }
      if (
        connection.socket.readyState !== WebSocket.OPEN ||
        this.connections.get(connection.connectionId) !== connection
      ) {
        return
      }
      const provider = new BrowserProvider(
        connection.endpointId,
        connection.connectionId,
        connection.identity,
        async (method, params) => {
          const response = await this.request(connection, method, params)
          if (!response.ok) {
            throw new Error(response.error.message)
          }
          return response.result
        },
        () => {
          const limits = this.settings.getSnapshot().assistant.contextCapture
          return {
            maxBytes: limits.unlimited ? null : limits.browserPageSizeLimitMiB * 1024 * 1024,
            maxNodes: limits.unlimited ? null : limits.browserPageNodeLimit,
          }
        },
      )
      connection.provider = provider
      connection.unregisterProvider = this.providerRegistry.register(provider)
    } catch (error) {
      connection.socket.close(1011, `Health check failed: ${errorMessage(error)}`.slice(0, 123))
    }
  }

  private request(
    connection: BrowserConnection,
    method: string,
    params: unknown,
  ): Promise<BrowserProviderResponseMessage> {
    const requestId = randomUUID()
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(
        () => {
          connection.pendingRequests.delete(requestId)
          reject(new Error('The browser extension request timed out.'))
        },
        method === browserProviderMethods.captureContext ? 30_000 : requestTimeoutMs,
      )
      connection.pendingRequests.set(requestId, { resolve, reject, timeout })
      this.send(connection.socket, { type: 'request', requestId, method, params })
    })
  }

  private send(socket: WebSocket, message: unknown): void {
    socket.send(JSON.stringify(message))
  }

  private async closeServer(server: WebSocketServer, code: number, reason: string): Promise<void> {
    for (const client of server.clients) {
      client.close(code, reason)
    }
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
}
