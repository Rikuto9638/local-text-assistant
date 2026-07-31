import {
  browserContextInspectContentRequestSchema,
  browserPageProbeContentRequestSchema,
  type BrowserContextInspectContentResult,
  type BrowserPageProbeContentResult,
} from '@local-text-assistant/protocols/providers/browser'
import { inspectInteraction } from '@/content/interaction'

export default defineContentScript({
  matches: ['<all_urls>'],
  allFrames: true,
  matchAboutBlank: true,
  main: () => {
    browser.runtime.onMessage.addListener((input: unknown, _sender, sendResponse) => {
      const inspect = browserContextInspectContentRequestSchema.safeParse(input)
      if (inspect.success) {
        sendResponse(inspectInteraction(inspect.data) satisfies BrowserContextInspectContentResult)
        return
      }

      const request = browserPageProbeContentRequestSchema.safeParse(input)
      if (!request.success) {
        return
      }

      sendResponse({
        type: 'browser-page-probe',
        activationId: request.data.activationId,
        nonce: request.data.nonce,
        documentId: request.data.documentId,
        revision: request.data.documentId,
        visible: document.visibilityState === 'visible',
        focused: document.hasFocus(),
        focusedElement: document.activeElement !== null,
      } satisfies BrowserPageProbeContentResult)
    })
  },
})
