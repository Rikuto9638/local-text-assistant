import {
  browserContextInspectContentRequestSchema,
  browserDocumentCaptureRequestSchema,
  browserDocumentChunkRequestSchema,
  browserEditApplyContentRequestSchema,
  browserEditPrepareContentRequestSchema,
  browserEditReleaseContentRequestSchema,
  browserInputInterceptActivateContentRequestSchema,
  browserInputInterceptDeactivateContentRequestSchema,
  browserPageProbeContentRequestSchema,
  type BrowserContextInspectContentResult,
  type BrowserPageProbeContentResult,
} from '@local-text-assistant/protocols/providers/browser'
import { inspectInteraction } from '@/content/interaction'
import { captureDocument, createDocumentTransfer, readDocumentChunk } from '@/content/capture'
import { documentRevision } from '@/content/revision'
import { applyEdit, prepareEdit, releaseEdit } from '@/content/edit'
import { activateInputInterception, deactivateInputInterception } from '@/content/input'
import '@/content/codemirror'
import '@/content/monaco'
import { refreshAdvancedEditors } from '@/content/editors'

export default defineContentScript({
  matches: ['<all_urls>'],
  allFrames: true,
  matchAboutBlank: true,
  main: () => {
    browser.runtime.onMessage.addListener((input: unknown, _sender, sendResponse) => {
      const activateInput = browserInputInterceptActivateContentRequestSchema.safeParse(input)
      if (activateInput.success) {
        sendResponse({
          active: activateInputInterception(
            activateInput.data.sessionId,
            activateInput.data.targetToken,
          ),
        })
        return
      }
      const deactivateInput = browserInputInterceptDeactivateContentRequestSchema.safeParse(input)
      if (deactivateInput.success) {
        sendResponse({
          deactivated: deactivateInputInterception(deactivateInput.data.sessionId),
        })
        return
      }
      const prepare = browserEditPrepareContentRequestSchema.safeParse(input)
      if (prepare.success) {
        sendResponse(prepareEdit(prepare.data))
        return
      }
      const apply = browserEditApplyContentRequestSchema.safeParse(input)
      if (apply.success) {
        sendResponse(applyEdit(apply.data.targetToken, apply.data.text))
        return
      }
      const release = browserEditReleaseContentRequestSchema.safeParse(input)
      if (release.success) {
        sendResponse({ released: releaseEdit(release.data.targetToken) })
        return
      }
      const capture = browserDocumentCaptureRequestSchema.safeParse(input)
      if (capture.success) {
        void createDocumentTransfer(captureDocument(capture.data))
          .then(sendResponse)
          .catch((error: unknown) =>
            sendResponse({ error: error instanceof Error ? error.message : String(error) }),
          )
        return true
      }
      const chunk = browserDocumentChunkRequestSchema.safeParse(input)
      if (chunk.success) {
        try {
          sendResponse(readDocumentChunk(chunk.data.transferId, chunk.data.index))
        } catch (error) {
          sendResponse({ error: error instanceof Error ? error.message : String(error) })
        }
        return
      }
      const inspect = browserContextInspectContentRequestSchema.safeParse(input)
      if (inspect.success) {
        const result = inspectInteraction(inspect.data)
        result.revision = documentRevision(inspect.data.documentId)
        sendResponse(result satisfies BrowserContextInspectContentResult)
        return
      }

      const request = browserPageProbeContentRequestSchema.safeParse(input)
      if (!request.success) {
        return
      }

      refreshAdvancedEditors()
      sendResponse({
        type: 'browser-page-probe',
        activationId: request.data.activationId,
        nonce: request.data.nonce,
        documentId: request.data.documentId,
        revision: documentRevision(request.data.documentId),
        visible: document.visibilityState === 'visible',
        focused: document.hasFocus(),
        focusedElement: document.activeElement !== null,
      } satisfies BrowserPageProbeContentResult)
    })
  },
})
