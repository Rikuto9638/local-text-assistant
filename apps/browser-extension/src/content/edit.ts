import {
  type BrowserEditApplyResult,
  type BrowserEditErrorCode,
  type BrowserEditOperation,
  type BrowserEditPrepareContentRequest,
  type BrowserEditPrepareResult,
} from '@local-text-assistant/protocols/providers/browser'

import { documentRevision } from './revision'

type TextControl = HTMLInputElement | HTMLTextAreaElement

type TextTarget = {
  kind: 'text-control'
  element: TextControl
  documentId: string
  revision: string
  operation: BrowserEditOperation
  value: string
  start: number
  end: number
}

type ContentEditableTarget = {
  kind: 'contenteditable'
  element: HTMLElement
  documentId: string
  revision: string
  operation: BrowserEditOperation
  value: string
  range: Range
}

type EditTarget = TextTarget | ContentEditableTarget

const supportedInputTypes = new Set(['text', 'search', 'url', 'tel'])
const advancedEditorSelector =
  '.ProseMirror, .cm-editor, .monaco-editor, [data-lexical-editor], [data-slate-editor]'
const targets = new Map<string, EditTarget>()

function failure(
  code: BrowserEditErrorCode,
  message: string,
): Extract<BrowserEditPrepareResult, { ok: false }> {
  return { ok: false, error: { code, message } }
}

export function editableTextControl(element: Element | null): TextControl | null {
  if (element?.closest(advancedEditorSelector)) {
    return null
  }
  if (element instanceof HTMLTextAreaElement) {
    return element
  }
  return element instanceof HTMLInputElement && supportedInputTypes.has(element.type.toLowerCase())
    ? element
    : null
}

export function editableContent(element: Element | null): HTMLElement | null {
  if (!(element instanceof HTMLElement)) {
    return null
  }
  const host = element.closest<HTMLElement>('[contenteditable]')
  if (
    !host?.isContentEditable ||
    host.matches(advancedEditorSelector) ||
    host.closest(advancedEditorSelector)
  ) {
    return null
  }
  return host
}

function containsRange(element: HTMLElement, range: Range): boolean {
  return element.contains(range.startContainer) && element.contains(range.endContainer)
}

function sameRange(left: Range, right: Range): boolean {
  return (
    left.startContainer === right.startContainer &&
    left.startOffset === right.startOffset &&
    left.endContainer === right.endContainer &&
    left.endOffset === right.endOffset
  )
}

function currentRange(element: HTMLElement): Range | null {
  const selection = getSelection()
  if (!selection || selection.rangeCount !== 1) {
    return null
  }
  const range = selection.getRangeAt(0)
  return containsRange(element, range) ? range : null
}

function validOperation(operation: BrowserEditOperation, collapsed: boolean): boolean {
  if (operation === 'replaceSelection') {
    return !collapsed
  }
  if (operation === 'insertAtCaret') {
    return collapsed
  }
  return true
}

export function prepareEdit(request: BrowserEditPrepareContentRequest): BrowserEditPrepareResult {
  if (
    !document.hasFocus() ||
    request.revision !== documentRevision(request.documentId) ||
    document.activeElement === null
  ) {
    return failure('target-invalid', 'The browser edit target changed.')
  }

  const control = editableTextControl(document.activeElement)
  if (control) {
    const start = control.selectionStart
    const end = control.selectionEnd
    if (control.disabled || control.readOnly || start === null || end === null) {
      return failure('unsupported', 'The focused form control cannot be edited.')
    }
    if (!validOperation(request.operation, start === end)) {
      return failure('target-invalid', 'The form control selection changed.')
    }
    const targetToken = crypto.randomUUID()
    targets.set(targetToken, {
      kind: 'text-control',
      element: control,
      documentId: request.documentId,
      revision: request.revision,
      operation: request.operation,
      value: control.value,
      start,
      end,
    })
    return { ok: true, targetToken }
  }

  const host = editableContent(document.activeElement)
  if (!host) {
    return failure('unsupported', 'The focused browser editor is not supported.')
  }
  const range = currentRange(host)
  if (!range || !validOperation(request.operation, range.collapsed)) {
    return failure('target-invalid', 'The contenteditable selection changed.')
  }
  const targetToken = crypto.randomUUID()
  targets.set(targetToken, {
    kind: 'contenteditable',
    element: host,
    documentId: request.documentId,
    revision: request.revision,
    operation: request.operation,
    value: host.innerText,
    range: range.cloneRange(),
  })
  return { ok: true, targetToken }
}

function validate(target: EditTarget): BrowserEditApplyResult | null {
  if (
    !target.element.isConnected ||
    !document.hasFocus() ||
    documentRevision(target.documentId) !== target.revision
  ) {
    return failure('target-invalid', 'The browser edit target changed.')
  }
  if (target.kind === 'text-control') {
    if (
      document.activeElement !== target.element ||
      target.element.disabled ||
      target.element.readOnly ||
      target.element.value !== target.value ||
      target.element.selectionStart !== target.start ||
      target.element.selectionEnd !== target.end
    ) {
      return failure('target-invalid', 'The form control changed.')
    }
    return null
  }
  if (editableContent(document.activeElement) !== target.element) {
    return failure('target-invalid', 'The contenteditable focus changed.')
  }
  const range = currentRange(target.element)
  return target.element.innerText === target.value && range && sameRange(range, target.range)
    ? null
    : failure('target-invalid', 'The contenteditable target changed.')
}

function applyTextControl(target: TextTarget, text: string): BrowserEditApplyResult {
  const start = target.operation === 'replaceInput' ? 0 : target.start
  const end = target.operation === 'replaceInput' ? target.value.length : target.end
  const inputType = target.operation === 'insertAtCaret' ? 'insertText' : 'insertReplacementText'
  const beforeInput = new InputEvent('beforeinput', {
    bubbles: true,
    cancelable: true,
    composed: true,
    data: text,
    inputType,
  })
  if (!target.element.dispatchEvent(beforeInput)) {
    return failure('rejected', 'The page rejected the browser text edit.')
  }
  const changed = validate(target)
  if (changed) {
    return changed
  }

  const value = target.value.slice(0, start) + text + target.value.slice(end)
  const prototype =
    target.element instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set
  if (!setter) {
    return failure('failed', 'The form control value setter is unavailable.')
  }
  setter.call(target.element, value)
  const caret = start + text.length
  target.element.setSelectionRange(caret, caret)
  target.element.dispatchEvent(
    new InputEvent('input', {
      bubbles: true,
      composed: true,
      data: text,
      inputType,
    }),
  )
  return target.element.value === value
    ? { ok: true }
    : failure('failed', 'The page did not retain the browser text edit.')
}

function applyContentEditable(target: ContentEditableTarget, text: string): BrowserEditApplyResult {
  const selection = getSelection()
  if (!selection) {
    return failure('failed', 'The contenteditable selection is unavailable.')
  }
  const range = target.range.cloneRange()
  if (target.operation === 'replaceInput') {
    range.selectNodeContents(target.element)
  }
  target.element.focus({ preventScroll: true })
  selection.removeAllRanges()
  selection.addRange(range)
  const before = target.element.innerText
  let executed = false
  try {
    executed = document.execCommand('insertText', false, text)
  } catch {
    return failure('failed', 'The browser could not edit the contenteditable target.')
  }
  if (!executed && target.element.innerText === before) {
    return failure('unsupported', 'The contenteditable editor rejected plain-text insertion.')
  }
  return { ok: true }
}

export function applyEdit(targetToken: string, text: string): BrowserEditApplyResult {
  const target = targets.get(targetToken)
  if (!target) {
    return failure('target-invalid', 'The browser edit target no longer exists.')
  }
  const invalid = validate(target)
  if (invalid) {
    targets.delete(targetToken)
    return invalid
  }
  const result =
    target.kind === 'text-control'
      ? applyTextControl(target, text)
      : applyContentEditable(target, text)
  if (result.ok || ['target-invalid', 'unsupported', 'failed'].includes(result.error.code)) {
    targets.delete(targetToken)
  }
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
