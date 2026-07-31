import type {
  BrowserCssRect,
  BrowserEditorKind,
} from '@local-text-assistant/protocols/providers/browser'
import { documentChanged } from './revision'

export type EditorInfo = {
  kind: Exclude<BrowserEditorKind, 'none'>
  element: HTMLElement
  value: string
  selectionStart: number
  selectionEnd: number
  readOnly: boolean
  bounds: BrowserCssRect | null
  caretRect: BrowserCssRect | null
  selectionRects: BrowserCssRect[]
  editTarget: TextTarget | RichTarget | null
}

export type TextTarget = {
  type: 'text'
  element: HTMLInputElement | HTMLTextAreaElement
}

export type RichTarget = {
  type: 'rich'
  element: HTMLElement
  range: Range
}

type RichEditorKind = 'contenteditable' | 'prosemirror' | 'lexical' | 'slate'

type MonacoSnapshot = {
  editorId: string
  value: string
  selectionStart: number
  selectionEnd: number
  modelVersion: number
  readOnly: boolean
  bounds: BrowserCssRect
  caretRect: BrowserCssRect | null
  selectionRects: BrowserCssRect[]
  focused: boolean
  singleSelection: boolean
}
type CodeMirrorSnapshot = MonacoSnapshot

const supportedInputTypes = new Set(['text', 'search', 'url', 'tel'])
const codeMirrorIdAttribute = 'data-local-text-assistant-codemirror-id'
const monacoIdAttribute = 'data-local-text-assistant-monaco-id'
const codeMirrorRequestEvent = 'local-text-assistant:codemirror-request'
const monacoRequestEvent = 'local-text-assistant:monaco-request'
const monacoSnapshots = new Map<string, MonacoSnapshot>()
const codeMirrorSnapshots = new Map<string, CodeMirrorSnapshot>()

export function editorChanged(): void {
  documentChanged()
}

function cssRect(value: DOMRect | DOMRectReadOnly): BrowserCssRect {
  return { x: value.x, y: value.y, width: value.width, height: value.height }
}

function visibleRect(
  value:
    | { left: number; top: number; right: number; bottom: number }
    | (DOMRectReadOnly & { x: number; y: number; width: number; height: number })
    | null,
): BrowserCssRect | null {
  if (!value || value.bottom <= value.top) return null
  return {
    x: 'x' in value ? value.x : value.left,
    y: 'y' in value ? value.y : value.top,
    width: 'width' in value ? value.width : value.right - value.left,
    height: 'height' in value ? value.height : value.bottom - value.top,
  }
}

function richKind(element: Element): RichEditorKind | null {
  if (element.closest('.cm-editor, .monaco-editor')) return null
  if (element.closest('.ProseMirror')) return 'prosemirror'
  if (element.closest('[data-lexical-editor]')) return 'lexical'
  if (element.closest('[data-slate-editor]')) return 'slate'
  return element.closest('[contenteditable]') ? 'contenteditable' : null
}

function richHost(element: Element, kind: RichEditorKind): HTMLElement | null {
  const selector =
    kind === 'prosemirror'
      ? '.ProseMirror'
      : kind === 'lexical'
        ? '[data-lexical-editor]'
        : kind === 'slate'
          ? '[data-slate-editor]'
          : '[contenteditable]'
  const host = element.closest<HTMLElement>(selector)
  return host?.isContentEditable ? host : null
}

const richBlockElements = new Set([
  'ADDRESS',
  'ARTICLE',
  'ASIDE',
  'BLOCKQUOTE',
  'DIV',
  'DL',
  'FIELDSET',
  'FIGURE',
  'FOOTER',
  'FORM',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'HEADER',
  'LI',
  'MAIN',
  'NAV',
  'OL',
  'P',
  'PRE',
  'SECTION',
  'TABLE',
  'TR',
  'UL',
])

export function readRichEditor(
  host: HTMLElement,
  range?: Range,
): { value: string; selectionStart: number | null; selectionEnd: number | null } {
  let value = ''
  let selectionStart: number | null = null
  let selectionEnd: number | null = null
  let trailingStructuralNewline = false

  const recordPoint = (node: Node, offset: number): void => {
    if (range?.startContainer === node && range.startOffset === offset)
      selectionStart = value.length
    if (range?.endContainer === node && range.endOffset === offset) selectionEnd = value.length
  }
  const recordIgnoredPoint = (node: Node): void => {
    if (range && node.contains(range.startContainer)) selectionStart = value.length
    if (range && node.contains(range.endContainer)) selectionEnd = value.length
  }
  const appendText = (text: string): void => {
    value += text
    trailingStructuralNewline = false
  }
  const appendStructuralNewline = (): void => {
    if (!value.endsWith('\n')) {
      value += '\n'
      trailingStructuralNewline = true
    }
  }
  const visit = (node: Node): void => {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.nodeValue ?? ''
      if (range?.startContainer === node)
        selectionStart = value.length + Math.min(range.startOffset, text.length)
      if (range?.endContainer === node)
        selectionEnd = value.length + Math.min(range.endOffset, text.length)
      appendText(text)
      return
    }
    if (!(node instanceof Element)) return
    const style = node instanceof HTMLElement ? getComputedStyle(node) : null
    if (
      node.matches(
        '[data-slate-zero-width], [hidden], [inert], [aria-hidden="true"], script, style, template',
      ) ||
      style?.display === 'none' ||
      style?.visibility === 'hidden'
    ) {
      recordIgnoredPoint(node)
      return
    }
    if (node instanceof HTMLBRElement) {
      recordPoint(node, 0)
      if (!node.classList.contains('ProseMirror-trailingBreak')) appendText('\n')
      return
    }

    recordPoint(node, 0)
    const children = [...node.childNodes]
    children.forEach((child, index) => {
      recordPoint(node, index)
      visit(child)
      if (child instanceof Element && richBlockElements.has(child.tagName)) {
        appendStructuralNewline()
      }
      recordPoint(node, index + 1)
    })
  }

  visit(host)
  if (trailingStructuralNewline) value = value.slice(0, -1)
  const length = value.length
  return {
    value,
    selectionStart: selectionStart === null ? null : Math.min(selectionStart, length),
    selectionEnd: selectionEnd === null ? null : Math.min(selectionEnd, length),
  }
}

function rangeRects(range: Range): BrowserCssRect[] {
  return [...range.getClientRects()]
    .filter((bounds) => bounds.width > 0 && bounds.height > 0)
    .slice(0, 256)
    .map(cssRect)
}

function textNodeIn(node: Node, direction: 'first' | 'last'): Text | null {
  if (node instanceof Text) return node.data.length > 0 ? node : null
  const children = [...node.childNodes]
  if (direction === 'last') children.reverse()
  for (const child of children) {
    const text = textNodeIn(child, direction)
    if (text && !text.parentElement?.closest('[data-slate-zero-width]')) return text
  }
  return null
}

function adjacentText(range: Range, host: HTMLElement, previous: boolean): Text | null {
  if (range.startContainer instanceof Text) {
    if (previous && range.startOffset > 0) return range.startContainer
    if (!previous && range.startOffset < range.startContainer.data.length)
      return range.startContainer
  }
  let node: Node = range.startContainer
  if (node instanceof Element) {
    const sibling = previous
      ? node.childNodes[range.startOffset - 1]
      : node.childNodes[range.startOffset]
    if (sibling) {
      const text = textNodeIn(sibling, previous ? 'last' : 'first')
      if (text) return text
    }
  }
  while (node !== host) {
    const sibling = previous ? node.previousSibling : node.nextSibling
    if (sibling) {
      const text = textNodeIn(sibling, previous ? 'last' : 'first')
      if (text) return text
    }
    const parent = node.parentNode
    if (!parent) return null
    node = parent
  }
  return null
}

function caretRect(range: Range, host: HTMLElement): BrowserCssRect | null {
  const direct = visibleRect(range.getBoundingClientRect())
  if (direct || !range.collapsed) return direct
  const previous = adjacentText(range, host, true)
  const next = adjacentText(range, host, false)
  const text = previous ?? next
  if (!text) return null
  const probe = document.createRange()
  const offset = previous
    ? range.startContainer === text
      ? range.startOffset
      : text.data.length
    : range.startContainer === text
      ? range.startOffset
      : 0
  probe.setStart(text, previous ? Math.max(0, offset - 1) : offset)
  probe.setEnd(text, previous ? offset : Math.min(text.data.length, offset + 1))
  const bounds = probe.getBoundingClientRect()
  if (bounds.height <= 0) return null
  return {
    x: previous ? bounds.right : bounds.left,
    y: bounds.top,
    width: 1,
    height: bounds.height,
  }
}

function textControl(element: Element | null): EditorInfo | null {
  const control =
    element instanceof HTMLTextAreaElement
      ? element
      : element instanceof HTMLInputElement && supportedInputTypes.has(element.type.toLowerCase())
        ? element
        : null
  if (!control || control.closest('.cm-editor, .monaco-editor')) return null
  const start = control.selectionStart
  const end = control.selectionEnd
  if (start === null || end === null) return null
  const bounds = visibleRect(control.getBoundingClientRect())
  return {
    kind: control instanceof HTMLTextAreaElement ? 'textarea' : 'input',
    element: control,
    value: control.value,
    selectionStart: start,
    selectionEnd: end,
    readOnly: control.readOnly || control.disabled,
    bounds,
    caretRect: null,
    selectionRects: [],
    editTarget: { type: 'text', element: control },
  }
}

function richEditor(element: Element | null): EditorInfo | null {
  if (!element) return null
  const kind = richKind(element)
  if (!kind) return null
  const host = richHost(element, kind)
  const selection = getSelection()
  if (!host || !selection || selection.rangeCount !== 1) return null
  const range = selection.getRangeAt(0)
  if (!host.contains(range.startContainer) || !host.contains(range.endContainer)) return null
  const content = readRichEditor(host, range)
  if (content.selectionStart === null || content.selectionEnd === null) return null
  const rectangles = rangeRects(range)
  return {
    kind,
    element: host,
    value: content.value,
    selectionStart: content.selectionStart,
    selectionEnd: content.selectionEnd,
    readOnly: !host.isContentEditable,
    bounds: visibleRect(host.getBoundingClientRect()),
    caretRect: range.collapsed ? caretRect(range, host) : null,
    selectionRects: range.collapsed ? [] : rectangles,
    editTarget:
      kind === 'contenteditable'
        ? { type: 'rich', element: host, range: range.cloneRange() }
        : null,
  }
}

function codeMirror(element: Element | null): EditorInfo | null {
  const host = element?.closest<HTMLElement>('.cm-editor')
  if (!host) return null
  const editorId = host.getAttribute(codeMirrorIdAttribute)
  const snapshot = editorId ? codeMirrorSnapshots.get(editorId) : null
  if (!snapshot?.focused || !snapshot.singleSelection) return null
  return {
    kind: 'codemirror',
    element: host,
    value: snapshot.value,
    selectionStart: snapshot.selectionStart,
    selectionEnd: snapshot.selectionEnd,
    readOnly: snapshot.readOnly,
    bounds: snapshot.bounds,
    caretRect: snapshot.caretRect,
    selectionRects: snapshot.selectionRects,
    editTarget: null,
  }
}

function monaco(element: Element | null): EditorInfo | null {
  const host = element?.closest<HTMLElement>(`[${monacoIdAttribute}]`)
  if (!host) return null
  const editorId = host.getAttribute(monacoIdAttribute)
  const snapshot = editorId ? monacoSnapshots.get(editorId) : null
  if (!snapshot?.focused || !snapshot.singleSelection) return null
  return {
    kind: 'monaco',
    element: host,
    value: snapshot.value,
    selectionStart: snapshot.selectionStart,
    selectionEnd: snapshot.selectionEnd,
    readOnly: snapshot.readOnly,
    bounds: snapshot.bounds,
    caretRect: snapshot.caretRect,
    selectionRects: snapshot.selectionRects,
    editTarget: null,
  }
}

export function activeEditor(): EditorInfo | null {
  refreshAdvancedEditors()
  const element = document.activeElement
  return codeMirror(element) ?? monaco(element) ?? richEditor(element) ?? textControl(element)
}

export function editorForElement(element: Element): EditorInfo | null {
  refreshAdvancedEditors()
  return codeMirror(element) ?? monaco(element) ?? richEditor(element) ?? textControl(element)
}

function sameRect(left: BrowserCssRect | null, right: BrowserCssRect | null): boolean {
  return (
    left === right ||
    (left !== null &&
      right !== null &&
      left.x === right.x &&
      left.y === right.y &&
      left.width === right.width &&
      left.height === right.height)
  )
}

function sameSnapshot(left: MonacoSnapshot | undefined, right: MonacoSnapshot): boolean {
  return (
    left !== undefined &&
    left.value === right.value &&
    left.selectionStart === right.selectionStart &&
    left.selectionEnd === right.selectionEnd &&
    left.modelVersion === right.modelVersion &&
    left.readOnly === right.readOnly &&
    left.focused === right.focused &&
    left.singleSelection === right.singleSelection &&
    sameRect(left.bounds, right.bounds) &&
    sameRect(left.caretRect, right.caretRect) &&
    left.selectionRects.length === right.selectionRects.length &&
    left.selectionRects.every((rect, index) => sameRect(rect, right.selectionRects[index]!))
  )
}

export function refreshAdvancedEditors(): void {
  dispatchEvent(new Event(codeMirrorRequestEvent))
  dispatchEvent(new Event(monacoRequestEvent))
}

export function updateMonacoSnapshot(snapshot: MonacoSnapshot): boolean {
  if (sameSnapshot(monacoSnapshots.get(snapshot.editorId), snapshot)) return false
  monacoSnapshots.set(snapshot.editorId, snapshot)
  return true
}

export function removeMonacoSnapshot(editorId: string): boolean {
  return monacoSnapshots.delete(editorId)
}

export function updateCodeMirrorSnapshot(snapshot: CodeMirrorSnapshot): boolean {
  if (sameSnapshot(codeMirrorSnapshots.get(snapshot.editorId), snapshot)) return false
  codeMirrorSnapshots.set(snapshot.editorId, snapshot)
  return true
}

export function removeCodeMirrorSnapshot(editorId: string): boolean {
  return codeMirrorSnapshots.delete(editorId)
}

export function editorStateKey(editor: EditorInfo): string {
  return `${editor.kind}:${editor.value}:${editor.selectionStart}:${editor.selectionEnd}`
}

export function capturedEditor(element: Element): {
  kind: Exclude<BrowserEditorKind, 'none' | 'input' | 'textarea'>
  value: string
  readOnly: boolean
} | null {
  const editorId = element.matches('.cm-editor')
    ? element.getAttribute(codeMirrorIdAttribute)
    : element.matches('.monaco-editor')
      ? element.getAttribute(monacoIdAttribute)
      : null
  const snapshot =
    (editorId
      ? element.matches('.cm-editor')
        ? codeMirrorSnapshots.get(editorId)
        : monacoSnapshots.get(editorId)
      : null) ?? null
  if (snapshot) {
    return {
      kind: element.matches('.cm-editor') ? 'codemirror' : 'monaco',
      value: snapshot.value,
      readOnly: snapshot.readOnly,
    }
  }
  const kind = richKind(element)
  const host = kind ? richHost(element, kind) : null
  return host === element && kind
    ? { kind, value: readRichEditor(host).value, readOnly: !host.isContentEditable }
    : null
}
