import type {
  BrowserContext,
  BrowserFamily,
} from '@local-text-assistant/protocols/providers/browser'

export type DesktopConnectionState =
  'connecting' | 'handshaking' | 'connected' | 'disconnected' | 'error'

export type BrowserExtensionDiagnosticSnapshot = {
  state: DesktopConnectionState
  browserFamily: BrowserFamily
  context: BrowserContext
  instanceId: string
  sessionId: string
  connectionId: string | null
  protocolVersion: number
  supportedFeatures: string[]
  port: number
  address: string
  reconnectAttempt: number
  reconnectInMs: number | null
  lastError: string | null
}

export type BrowserExtensionDiagnosticCommand =
  { type: 'set-port'; port: number } | { type: 'reset-port' }
