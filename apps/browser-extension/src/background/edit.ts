import {
  browserEditApplyMessageType,
  browserEditApplyResultSchema,
  browserEditPrepareMessageType,
  browserEditPrepareResultSchema,
  browserEditReleaseMessageType,
  browserEditReleaseResultSchema,
  type BrowserEditApplyParams,
  type BrowserEditApplyResult,
  type BrowserEditPrepareParams,
  type BrowserEditPrepareResult,
  type BrowserEditReleaseResult,
} from '@local-text-assistant/protocols/providers/browser'

export type EditRoute = {
  tabId: number
  frameId: number
  documentId: string
}

function invalid(message: string): BrowserEditApplyResult {
  return { ok: false, error: { code: 'target-invalid', message } }
}

export class BrowserEditStore {
  private readonly routes = new Map<string, EditRoute>()

  async prepare(params: BrowserEditPrepareParams): Promise<BrowserEditPrepareResult> {
    const result = browserEditPrepareResultSchema.parse(
      await browser.tabs.sendMessage(
        params.target.tabId,
        {
          type: browserEditPrepareMessageType,
          activationId: params.activationId,
          documentId: params.target.documentId,
          revision: params.target.revision,
          operation: params.operation,
        },
        { frameId: params.target.frameId, documentId: params.target.documentId },
      ),
    )
    if (result.ok) {
      this.routes.set(result.targetToken, {
        tabId: params.target.tabId,
        frameId: params.target.frameId,
        documentId: params.target.documentId,
      })
    }
    return result
  }

  async apply(params: BrowserEditApplyParams): Promise<BrowserEditApplyResult> {
    const route = this.routes.get(params.targetToken)
    if (!route) {
      return invalid('The browser edit target no longer exists.')
    }
    try {
      const result = browserEditApplyResultSchema.parse(
        await browser.tabs.sendMessage(
          route.tabId,
          {
            type: browserEditApplyMessageType,
            targetToken: params.targetToken,
            text: params.text,
          },
          { frameId: route.frameId, documentId: route.documentId },
        ),
      )
      if (result.ok || ['target-invalid', 'unsupported', 'failed'].includes(result.error.code)) {
        this.routes.delete(params.targetToken)
      }
      return result
    } catch {
      this.routes.delete(params.targetToken)
      return invalid('The browser document changed before the edit was applied.')
    }
  }

  async release(targetToken: string): Promise<BrowserEditReleaseResult> {
    const route = this.routes.get(targetToken)
    this.routes.delete(targetToken)
    if (!route) {
      return { released: false }
    }
    try {
      return browserEditReleaseResultSchema.parse(
        await browser.tabs.sendMessage(
          route.tabId,
          { type: browserEditReleaseMessageType, targetToken },
          { frameId: route.frameId, documentId: route.documentId },
        ),
      )
    } catch {
      return { released: false }
    }
  }

  route(targetToken: string): EditRoute | null {
    return this.routes.get(targetToken) ?? null
  }

  clear(): void {
    const routes = [...this.routes.entries()]
    this.routes.clear()
    for (const [targetToken, route] of routes) {
      void browser.tabs
        .sendMessage(
          route.tabId,
          { type: browserEditReleaseMessageType, targetToken },
          { frameId: route.frameId, documentId: route.documentId },
        )
        .catch(() => undefined)
    }
  }
}
