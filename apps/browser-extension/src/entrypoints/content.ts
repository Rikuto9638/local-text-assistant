import {
  browserPageProbeContentRequestSchema,
  type BrowserPageProbeContentResult,
} from '@local-text-assistant/protocols/providers/browser'

const documentId = crypto.randomUUID()
const revision = crypto.randomUUID()

export default defineContentScript({
  matches: ['<all_urls>'],
  allFrames: true,
  matchAboutBlank: true,
  main: () => {
    browser.runtime.onMessage.addListener((input: unknown) => {
      const request = browserPageProbeContentRequestSchema.safeParse(input)
      if (!request.success) {
        return
      }

      return {
        type: 'browser-page-probe',
        activationId: request.data.activationId,
        nonce: request.data.nonce,
        documentId,
        revision,
        visible: document.visibilityState === 'visible',
        focused: document.hasFocus(),
        focusedElement: document.activeElement !== null,
      } satisfies BrowserPageProbeContentResult
    })
  },
})
