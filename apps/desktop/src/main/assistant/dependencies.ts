import type { NativeHelperState } from '@shared/contracts/native-helper'
import type { PersistedSettings } from '@shared/contracts/settings'
import type { AssistantAction } from '@shared/contracts/surface'

export type SurfaceInputRequested =
  | {
      surfaceId: string
      command: 'previous' | 'next' | 'reverseTab' | 'first' | 'last' | 'activate'
    }
  | {
      surfaceId: string
      command: 'action'
      action: AssistantAction
    }

export type SurfaceNavigationRequested =
  | {
      surfaceId: string
      command: 'previous' | 'next' | 'first' | 'last' | 'activate' | 'copyAndClose'
    }
  | {
      surfaceId: string
      command: 'action'
      action: AssistantAction
    }

export type NativeInputActivity = {
  sequence: number
  kind: 'textChanged' | 'potentialTextEdit' | 'pointer' | 'focusChanged'
  occurredAt: string
}

export type NativeInputCommandRequested = {
  sessionId: string
  command: string
}

export type NativeInputInterceptionDismissed = {
  sessionId: string
  reason: string
}

export interface AssistantSettings {
  getSnapshot(): PersistedSettings
}

export interface NativeStatePort {
  getState(): NativeHelperState
  onStateChanged(listener: (state: NativeHelperState) => void): () => void
}

export interface IntegrationHealthPort extends NativeStatePort {
  reportIntegrationError(errorCode: string): void
  clearIntegrationError(errorCode: string): void
}

export type NativeOperationError = {
  code: string
  debugMessage: string
}

export type NativeOperationResult = { ok: true } | { ok: false; error: NativeOperationError }
