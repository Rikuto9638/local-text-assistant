import {
  browserInputActivityEventSchema,
  browserInputCommandEventSchema,
  browserInputContentActivityMessageSchema,
  browserInputContentCommandMessageSchema,
  browserInputContentDismissedMessageSchema,
  browserInputInterceptActivateContentRequestSchema,
  browserInputInterceptActivateResultSchema,
  browserInputInterceptDeactivateContentRequestSchema,
  browserInputInterceptDeactivateResultSchema,
  browserInputInterceptionDismissedEventSchema,
  browserProviderMethods,
  type BrowserInputInterceptActivateParams,
} from '@local-text-assistant/protocols/providers/browser'

import type { BrowserEditStore, EditRoute } from './edit'

type InterceptionRoute = EditRoute & {
  targetToken: string
}

type Emit = (method: string, params: unknown) => void

function senderTarget(
  sender: Browser.runtime.MessageSender,
  revision: number,
): { tabId: number; frameId: number; documentId: string; revision: string } | null {
  const tabId = sender.tab?.id
  const frameId = sender.frameId
  const documentId = sender.documentId
  return tabId === undefined || frameId === undefined || !documentId
    ? null
    : {
        tabId,
        frameId,
        documentId,
        revision: `${documentId}:${revision}`,
      }
}

function matchesSender(route: EditRoute, sender: Browser.runtime.MessageSender): boolean {
  return (
    sender.tab?.id === route.tabId &&
    sender.frameId === route.frameId &&
    sender.documentId === route.documentId
  )
}

export class BrowserInputStore {
  private readonly observers = new Set<string>()
  private readonly interceptions = new Map<string, InterceptionRoute>()
  private sequence = 0

  constructor(
    private readonly edits: BrowserEditStore,
    private readonly emit: Emit,
  ) {}

  startObservation(observerId: string): boolean {
    const size = this.observers.size
    this.observers.add(observerId)
    return this.observers.size !== size
  }

  stopObservation(observerId: string): boolean {
    return this.observers.delete(observerId)
  }

  async activateInterception(params: BrowserInputInterceptActivateParams): Promise<boolean> {
    const route = this.edits.route(params.targetToken)
    if (!route) {
      return false
    }
    const result = browserInputInterceptActivateResultSchema.parse(
      await browser.tabs.sendMessage(
        route.tabId,
        browserInputInterceptActivateContentRequestSchema.parse({
          type: 'browser-input-intercept-activate',
          sessionId: params.sessionId,
          targetToken: params.targetToken,
        }),
        { frameId: route.frameId, documentId: route.documentId },
      ),
    )
    if (result.active) {
      this.interceptions.set(params.sessionId, { ...route, targetToken: params.targetToken })
    }
    return result.active
  }

  async deactivateInterception(sessionId: string): Promise<boolean> {
    const route = this.interceptions.get(sessionId)
    this.interceptions.delete(sessionId)
    if (!route) {
      return false
    }
    try {
      const result = browserInputInterceptDeactivateResultSchema.parse(
        await browser.tabs.sendMessage(
          route.tabId,
          browserInputInterceptDeactivateContentRequestSchema.parse({
            type: 'browser-input-intercept-deactivate',
            sessionId,
          }),
          { frameId: route.frameId, documentId: route.documentId },
        ),
      )
      return result.deactivated
    } catch {
      return false
    }
  }

  handleContentMessage(input: unknown, sender: Browser.runtime.MessageSender): void {
    const activity = browserInputContentActivityMessageSchema.safeParse(input)
    if (activity.success) {
      const target = senderTarget(sender, activity.data.revision)
      if (!target) {
        return
      }
      for (const observerId of this.observers) {
        this.emit(
          browserProviderMethods.inputActivity,
          browserInputActivityEventSchema.parse({
            observerId,
            sequence: this.sequence++,
            occurredAt: new Date().toISOString(),
            kind: activity.data.kind,
            target,
          }),
        )
      }
      return
    }

    const command = browserInputContentCommandMessageSchema.safeParse(input)
    if (command.success) {
      const route = this.interceptions.get(command.data.sessionId)
      if (!route || !matchesSender(route, sender)) {
        return
      }
      this.emit(
        browserProviderMethods.inputCommand,
        browserInputCommandEventSchema.parse(command.data),
      )
      return
    }

    const dismissed = browserInputContentDismissedMessageSchema.safeParse(input)
    if (!dismissed.success) {
      return
    }
    const route = this.interceptions.get(dismissed.data.sessionId)
    if (!route || !matchesSender(route, sender)) {
      return
    }
    this.interceptions.delete(dismissed.data.sessionId)
    this.emit(
      browserProviderMethods.inputInterceptionDismissed,
      browserInputInterceptionDismissedEventSchema.parse(dismissed.data),
    )
  }

  clear(): void {
    const sessionIds = [...this.interceptions.keys()]
    this.observers.clear()
    for (const sessionId of sessionIds) {
      void this.deactivateInterception(sessionId)
    }
  }
}
