import type { ChatClient } from 'foundry-local-sdk'
import type { FoundryService } from '@main/foundry/service'
import { broadcastToRendererWindows } from '@main/ipc/broadcast'
import type {
  AutocompleteRequest,
  InferenceParameters,
  SelectedTextActionRequest,
} from '@shared/contracts/inference'
import { ipcChannels } from '@shared/ipc/channels'
import {
  buildAutocompleteMessages,
  buildSelectedTextActionMessages,
  type ChatMessage,
} from './prompts'

type InferenceKind = 'autocomplete' | 'selectedText'

type ActiveRequest = {
  kind: InferenceKind
  cancelled: boolean
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function getTokenCount(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

export class InferenceService {
  private readonly requests = new Map<string, ActiveRequest>()
  private readonly activeRequestIds = new Map<InferenceKind, string>()
  private loadedModelId: string | null

  constructor(private readonly foundryService: FoundryService) {
    this.loadedModelId = foundryService.getRuntimeSnapshot().loadedModelId
    foundryService.subscribeRuntime((snapshot) => {
      if (snapshot.loadedModelId !== this.loadedModelId) {
        this.cancelAll()
        this.loadedModelId = snapshot.loadedModelId
      }
    })
  }

  startAutocomplete(request: AutocompleteRequest): void {
    this.start(
      'autocomplete',
      request.requestId,
      request.parameters,
      buildAutocompleteMessages(request),
    )
  }

  startSelectedTextAction(request: SelectedTextActionRequest): void {
    this.start(
      'selectedText',
      request.requestId,
      request.parameters,
      buildSelectedTextActionMessages(request),
    )
  }

  cancel(requestId: string): void {
    const request = this.requests.get(requestId)
    if (request) {
      request.cancelled = true
    }
  }

  private start(
    kind: InferenceKind,
    requestId: string,
    parameters: InferenceParameters,
    messages: ChatMessage[],
  ): void {
    if (this.requests.has(requestId)) {
      broadcastToRendererWindows(ipcChannels.inference.failed, {
        requestId,
        message: `An inference request with ID '${requestId}' is already running.`,
      })
      return
    }

    const activeRequestId = this.activeRequestIds.get(kind)
    if (activeRequestId) {
      this.cancel(activeRequestId)
    }

    let chatClient: ChatClient
    try {
      chatClient = this.foundryService.createChatClient()
      chatClient.settings.temperature = parameters.temperature
      chatClient.settings.topP = parameters.topP
      chatClient.settings.maxTokens = parameters.maxTokens
    } catch (error) {
      broadcastToRendererWindows(ipcChannels.inference.failed, {
        requestId,
        message: getErrorMessage(error),
      })
      return
    }

    const request: ActiveRequest = { kind, cancelled: false }
    this.requests.set(requestId, request)
    this.activeRequestIds.set(kind, requestId)
    void this.run(requestId, request, chatClient, messages)
  }

  private async run(
    requestId: string,
    request: ActiveRequest,
    chatClient: ChatClient,
    messages: ChatMessage[],
  ): Promise<void> {
    const startedAt = Date.now()
    let text = ''
    let promptTokens: number | null = null
    let completionTokens: number | null = null

    try {
      for await (const chunk of chatClient.completeStreamingChat(messages)) {
        if (request.cancelled) {
          break
        }

        const chunkPromptTokens = getTokenCount(chunk.usage?.prompt_tokens)
        const chunkCompletionTokens = getTokenCount(chunk.usage?.completion_tokens)
        if (chunkPromptTokens !== null) {
          promptTokens = chunkPromptTokens
        }
        if (chunkCompletionTokens !== null) {
          completionTokens = chunkCompletionTokens
        }

        const delta = chunk.choices?.[0]?.delta?.content
        if (typeof delta === 'string' && delta.length > 0) {
          text += delta
          broadcastToRendererWindows(ipcChannels.inference.delta, { requestId, delta })
        }
      }

      if (request.cancelled) {
        broadcastToRendererWindows(ipcChannels.inference.cancelled, { requestId })
      } else {
        broadcastToRendererWindows(ipcChannels.inference.completed, {
          requestId,
          text,
          durationMs: Date.now() - startedAt,
          promptTokens,
          completionTokens,
        })
      }
    } catch (error) {
      if (request.cancelled) {
        broadcastToRendererWindows(ipcChannels.inference.cancelled, { requestId })
      } else {
        broadcastToRendererWindows(ipcChannels.inference.failed, {
          requestId,
          message: getErrorMessage(error),
        })
      }
    } finally {
      if (this.requests.get(requestId) === request) {
        this.requests.delete(requestId)
      }
      if (this.activeRequestIds.get(request.kind) === requestId) {
        this.activeRequestIds.delete(request.kind)
      }
    }
  }

  private cancelAll(): void {
    for (const request of this.requests.values()) {
      request.cancelled = true
    }
  }
}
