import {
  type BrowserEditApplyResult,
  type BrowserEditErrorCode,
  type BrowserEditOperation,
  type BrowserEditPrepareContentRequest,
  type BrowserEditPrepareResult,
} from '@local-text-assistant/protocols/providers/browser'

import {
  activeEditor,
  type EditorInfo,
  readRichEditor,
  type RichTarget,
  type TextTarget,
} from './editors'
import { documentRevision } from './revision'

type Target = {
  documentId: string
  revision: string
  operation: BrowserEditOperation
  value: string
  start: number
  end: number
  editor: TextTarget | RichTarget
}

const targets = new Map<string, Target>()

function failure(
  code: BrowserEditErrorCode,
  message: string,
): Extract<BrowserEditPrepareResult, { ok: false }> {
  return { ok: false, error: { code, message } }
}

function operationAllowed(editor: EditorInfo, operation: BrowserEditOperation): boolean {
  if (operation === 'replaceSelection') return editor.selectionStart !== editor.selectionEnd
  if (operation === 'insertAtCaret') return editor.selectionStart === editor.selectionEnd
  return true
}

function matches(target: Target, editor = activeEditor()): boolean {
  if (
    !editor ||
    !editor.editTarget ||
    editor.editTarget.type !== target.editor.type ||
    editor.element !== target.editor.element ||
    editor.value !== target.value ||
    editor.selectionStart !== target.start ||
    editor.selectionEnd !== target.end
  )
    return false
  return true
}

export function prepareEdit(request: BrowserEditPrepareContentRequest): BrowserEditPrepareResult {
  if (!document.hasFocus() || request.revision !== documentRevision(request.documentId)) {
    return failure('target-invalid', 'The browser edit target changed.')
  }
  const editor = activeEditor()
  if (!editor || editor.readOnly) {
    return failure('unsupported', 'The focused browser editor cannot be edited.')
  }
  if (!['input', 'textarea', 'contenteditable'].includes(editor.kind)) {
    return failure('unsupported', 'This browser editor is available for read-only actions only.')
  }
  if (!operationAllowed(editor, request.operation)) {
    return failure('target-invalid', 'The browser editor selection changed.')
  }

  if (!editor.editTarget) {
    return failure('unsupported', 'This browser editor is available for read-only actions only.')
  }

  const targetToken = crypto.randomUUID()
  targets.set(targetToken, {
    documentId: request.documentId,
    revision: request.revision,
    operation: request.operation,
    value: editor.value,
    start: editor.selectionStart,
    end: editor.selectionEnd,
    editor:
      editor.editTarget.type === 'rich'
        ? { ...editor.editTarget, range: editor.editTarget.range.cloneRange() }
        : editor.editTarget,
  })
  return { ok: true, targetToken }
}

function validate(target: Target): BrowserEditApplyResult | null {
  if (
    !target.editor.element.isConnected ||
    !document.hasFocus() ||
    documentRevision(target.documentId) !== target.revision ||
    !matches(target)
  ) {
    return failure('target-invalid', 'The browser edit target changed.')
  }
  return null
}

function applyText(target: Target & { editor: TextTarget }, text: string): BrowserEditApplyResult {
  const element = target.editor.element
  const start = target.operation === 'replaceInput' ? 0 : target.start
  const end = target.operation === 'replaceInput' ? target.value.length : target.end
  const inputType = target.operation === 'insertAtCaret' ? 'insertText' : 'insertReplacementText'
  if (
    !element.dispatchEvent(
      new InputEvent('beforeinput', {
        bubbles: true,
        cancelable: true,
        composed: true,
        data: text,
        inputType,
      }),
    )
  ) {
    return failure('rejected', 'The page rejected the browser text edit.')
  }
  const changed = validate(target)
  if (changed) return changed
  const value = target.value.slice(0, start) + text + target.value.slice(end)
  const prototype =
    element instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set
  if (!setter) return failure('failed', 'The form control value setter is unavailable.')
  setter.call(element, value)
  const caret = start + text.length
  element.setSelectionRange(caret, caret)
  element.dispatchEvent(
    new InputEvent('input', { bubbles: true, composed: true, data: text, inputType }),
  )
  return element.value === value
    ? { ok: true }
    : failure('failed', 'The page did not retain the browser text edit.')
}

function applyRich(target: Target & { editor: RichTarget }, text: string): BrowserEditApplyResult {
  const selection = getSelection()
  if (!selection) return failure('failed', 'The browser editor selection is unavailable.')
  const range = target.editor.range.cloneRange()
  if (target.operation === 'replaceInput') range.selectNodeContents(target.editor.element)
  const inputType = target.operation === 'insertAtCaret' ? 'insertText' : 'insertReplacementText'
  target.editor.element.focus({ preventScroll: true })
  selection.removeAllRanges()
  selection.addRange(range)
  if (
    !target.editor.element.dispatchEvent(
      new InputEvent('beforeinput', {
        bubbles: true,
        cancelable: true,
        composed: true,
        data: text,
        inputType,
      }),
    )
  ) {
    return failure('rejected', 'The editor rejected browser text insertion.')
  }
  const changed = validate(target)
  if (changed) return changed
  range.deleteContents()
  const inserted = document.createTextNode(text)
  range.insertNode(inserted)
  range.setStartAfter(inserted)
  range.collapse(true)
  selection.removeAllRanges()
  selection.addRange(range)
  target.editor.element.dispatchEvent(
    new InputEvent('input', { bubbles: true, composed: true, data: text, inputType }),
  )
  const expected =
    target.operation === 'replaceInput'
      ? text
      : target.value.slice(0, target.start) + text + target.value.slice(target.end)
  return readRichEditor(target.editor.element).value.replaceAll('\r\n', '\n') ===
    expected.replaceAll('\r\n', '\n')
    ? { ok: true }
    : failure('failed', 'The editor did not retain the browser edit.')
}

export function applyEdit(targetToken: string, text: string): BrowserEditApplyResult {
  const target = targets.get(targetToken)
  if (!target) return failure('target-invalid', 'The browser edit target no longer exists.')
  const invalid = validate(target)
  if (invalid) {
    targets.delete(targetToken)
    return invalid
  }
  let result: BrowserEditApplyResult
  if (target.editor.type === 'text') result = applyText({ ...target, editor: target.editor }, text)
  else result = applyRich({ ...target, editor: target.editor }, text)
  if (result.ok || result.error.code !== 'rejected') targets.delete(targetToken)
  return result
}

export function releaseEdit(targetToken: string): boolean {
  return targets.delete(targetToken)
}

export function isEditTargetCurrent(targetToken: string): boolean {
  const target = targets.get(targetToken)
  return Boolean(target && validate(target) === null)
}

addEventListener('pagehide', () => targets.clear())
