import {
  browserContextInspectMessageType,
  browserGeometryRectLimit,
  type BrowserContextInspectContentRequest,
  type BrowserContextInspectContentResult,
  type BrowserCssRect,
  type BrowserInteractionTarget,
  type BrowserViewport,
} from '@local-text-assistant/protocols/providers/browser'
import { editorForElement } from './editors'

function rect(value: DOMRect): BrowserCssRect {
  return {
    x: value.x,
    y: value.y,
    width: value.width,
    height: value.height,
  }
}

const mirroredStyleProperties = [
  'border-bottom-style',
  'border-bottom-width',
  'border-left-style',
  'border-left-width',
  'border-right-style',
  'border-right-width',
  'border-top-style',
  'border-top-width',
  'box-sizing',
  'direction',
  'font-family',
  'font-size',
  'font-stretch',
  'font-style',
  'font-variant',
  'font-weight',
  'letter-spacing',
  'line-height',
  'padding-bottom',
  'padding-left',
  'padding-right',
  'padding-top',
  'tab-size',
  'text-align',
  'text-indent',
  'text-transform',
  'word-spacing',
] as const

function intersectRect(left: DOMRect, right: DOMRect): BrowserCssRect | null {
  const x = Math.max(left.left, right.left)
  const y = Math.max(left.top, right.top)
  const rightEdge = Math.min(left.right, right.right)
  const bottom = Math.min(left.bottom, right.bottom)
  return rightEdge > x && bottom > y ? { x, y, width: rightEdge - x, height: bottom - y } : null
}

function hasTransform(element: Element): boolean {
  let current: Element | null = element
  while (current) {
    if (getComputedStyle(current).transform !== 'none') {
      return true
    }
    current = current.parentElement
  }
  return false
}

function textControlGeometry(element: HTMLInputElement | HTMLTextAreaElement): {
  caretRect: BrowserCssRect | null
  selectionRects: BrowserCssRect[]
} {
  const start = element.selectionStart
  const end = element.selectionEnd
  if (start === null || end === null || hasTransform(element)) {
    return { caretRect: null, selectionRects: [] }
  }

  const computed = getComputedStyle(element)
  const bounds = element.getBoundingClientRect()
  const mirror = document.createElement('div')
  mirror.dataset.localTextAssistantIgnore = ''
  mirror.style.position = 'absolute'
  mirror.style.left = '-10000px'
  mirror.style.top = '0'
  mirror.style.visibility = 'hidden'
  mirror.style.width = computed.width
  mirror.style.height = computed.height
  mirror.style.overflow = 'hidden'
  mirror.style.whiteSpace = element instanceof HTMLTextAreaElement ? 'pre-wrap' : 'pre'
  mirror.style.overflowWrap = element instanceof HTMLTextAreaElement ? 'break-word' : 'normal'
  for (const property of mirroredStyleProperties) {
    mirror.style.setProperty(property, computed.getPropertyValue(property))
  }

  mirror.append(document.createTextNode(element.value.slice(0, start)))
  const marker = document.createElement('span')
  marker.textContent = start === end ? '\u200b' : element.value.slice(start, end)
  if (start === end) {
    marker.style.display = 'inline-block'
    marker.style.width = '1px'
    marker.style.height = computed.lineHeight === 'normal' ? computed.fontSize : computed.lineHeight
  }
  mirror.append(marker)
  document.documentElement.append(mirror)

  try {
    const mirrorBounds = mirror.getBoundingClientRect()
    const map = (value: DOMRect): DOMRect =>
      new DOMRect(
        bounds.left + value.left - mirrorBounds.left - element.scrollLeft,
        bounds.top + value.top - mirrorBounds.top - element.scrollTop,
        value.width,
        value.height,
      )
    if (start === end) {
      const markerBounds = map(marker.getBoundingClientRect())
      const visible = intersectRect(
        new DOMRect(markerBounds.x, markerBounds.y, 1, markerBounds.height),
        bounds,
      )
      return {
        caretRect: visible
          ? { x: visible.x, y: visible.y, width: 1, height: visible.height }
          : null,
        selectionRects: [],
      }
    }
    return {
      caretRect: null,
      selectionRects: [...marker.getClientRects()]
        .map(map)
        .map((selection) => intersectRect(selection, bounds))
        .filter((selection): selection is BrowserCssRect => selection !== null)
        .slice(0, browserGeometryRectLimit),
    }
  } finally {
    mirror.remove()
  }
}

function viewport(): BrowserViewport {
  const visual = window.visualViewport
  return {
    width: window.innerWidth,
    height: window.innerHeight,
    devicePixelRatio: window.devicePixelRatio,
    visualViewport: {
      offsetLeft: visual?.offsetLeft ?? 0,
      offsetTop: visual?.offsetTop ?? 0,
      width: visual?.width ?? window.innerWidth,
      height: visual?.height ?? window.innerHeight,
      scale: visual?.scale ?? 1,
    },
  }
}

function caretPosition(
  element: Element,
  selection: Selection | null,
): BrowserInteractionTarget['focusedElement']['caretPosition'] {
  if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
    const start = element.selectionStart
    const end = element.selectionEnd
    if (start === null || end === null || start !== end) {
      return 'unknown'
    }
    return end === 0 ? 'start' : end === element.value.length ? 'end' : 'middle'
  }
  if (
    !(element instanceof HTMLElement) ||
    !element.isContentEditable ||
    !selection?.isCollapsed ||
    selection.rangeCount !== 1
  ) {
    return 'unknown'
  }
  const range = selection.getRangeAt(0)
  if (!element.contains(range.startContainer)) {
    return 'unknown'
  }
  const contents = document.createRange()
  contents.selectNodeContents(element)
  const contentLength = contents.toString().length
  contents.setEnd(range.startContainer, range.startOffset)
  const caretOffset = contents.toString().length
  if (caretOffset === 0) {
    return 'start'
  }
  if (caretOffset === contentLength) {
    return 'end'
  }
  return 'middle'
}

function contentEditableCaretRect(
  element: Element,
  selection: Selection | null,
): BrowserCssRect | null {
  if (
    !(element instanceof HTMLElement) ||
    !element.isContentEditable ||
    !selection?.isCollapsed ||
    selection.rangeCount !== 1 ||
    !element.contains(selection.anchorNode)
  ) {
    return null
  }
  const bounds = selection.getRangeAt(0).getBoundingClientRect()
  return bounds.height > 0 ? rect(bounds) : null
}

function interaction(): BrowserInteractionTarget {
  const element = document.activeElement ?? document.documentElement
  const selection = window.getSelection()
  const isInput = element instanceof HTMLInputElement
  const isTextArea = element instanceof HTMLTextAreaElement
  const isPassword = isInput && element.type.toLowerCase() === 'password'
  const isContentEditable = element instanceof HTMLElement && element.isContentEditable
  const editor = isPassword ? null : editorForElement(element)
  const editorKind = editor?.kind ?? 'none'
  const isReadOnly =
    isPassword ||
    (editor?.readOnly ??
      (isInput || isTextArea ? element.readOnly || element.disabled : !isContentEditable))
  const isEditable = editorKind !== 'none' && !isReadOnly && !isPassword
  const textGeometry =
    !isPassword && (editorKind === 'input' || editorKind === 'textarea')
      ? textControlGeometry(element as HTMLInputElement | HTMLTextAreaElement)
      : null

  let selectionStatus: BrowserInteractionTarget['selection']['status'] = 'empty'
  let hasMeaningfulText = false
  let rectangles: BrowserCssRect[] = []
  if (isPassword) {
    selectionStatus = 'unavailable'
  } else if (editor) {
    if (editor.selectionStart !== editor.selectionEnd) {
      selectionStatus = 'present'
      hasMeaningfulText =
        editor.value.slice(editor.selectionStart, editor.selectionEnd).trim().length > 0
      rectangles = textGeometry?.selectionRects ?? editor.selectionRects
    }
  } else if (selection && selection.rangeCount > 0 && !selection.isCollapsed) {
    selectionStatus = 'present'
    hasMeaningfulText = selection.toString().trim().length > 0
    rectangles = Array.from({ length: selection.rangeCount }, (_, index) =>
      [...selection.getRangeAt(index).getClientRects()]
        .filter((bounds) => bounds.width > 0 && bounds.height > 0)
        .map(rect),
    )
      .flat()
      .slice(0, browserGeometryRectLimit)
  }

  const bounds = editor?.element.getBoundingClientRect() ?? element.getBoundingClientRect()
  const contentStatus =
    isPassword || editorKind === 'none'
      ? 'unknown'
      : (editor?.value ?? '').length === 0
        ? 'empty'
        : 'nonEmpty'
  const caret =
    editor && editor.selectionStart === editor.selectionEnd
      ? editor.selectionEnd === 0
        ? 'start'
        : editor.selectionEnd === editor.value.length
          ? 'end'
          : 'middle'
      : caretPosition(element, selection)

  return {
    selection: {
      status: selectionStatus,
      hasMeaningfulText,
      rectangles,
    },
    focusedElement: {
      tagName: element.tagName.toLowerCase(),
      bounds: bounds.width > 0 && bounds.height > 0 ? rect(bounds) : null,
      editorKind,
      isEditable,
      isReadOnly,
      isPassword,
      contentStatus,
      caretPosition: caret,
      caretRect:
        textGeometry?.caretRect ??
        editor?.caretRect ??
        contentEditableCaretRect(element, selection),
    },
  }
}

function focusedChildFrame(): BrowserContextInspectContentResult['focusedChildFrame'] {
  const element = document.activeElement
  if (!(element instanceof HTMLIFrameElement || element instanceof HTMLFrameElement)) {
    return null
  }
  let current: Element | null = element
  let transformed = false
  while (current) {
    if (getComputedStyle(current).transform !== 'none') {
      transformed = true
      break
    }
    current = current.parentElement
  }
  return {
    bounds: rect(element.getBoundingClientRect()),
    clientLeft: element.clientLeft,
    clientTop: element.clientTop,
    transformed,
  }
}

export function inspectInteraction(
  request: BrowserContextInspectContentRequest,
): BrowserContextInspectContentResult {
  return {
    type: browserContextInspectMessageType,
    activationId: request.activationId,
    documentId: request.documentId,
    revision: request.documentId,
    visible: document.visibilityState === 'visible',
    focused: document.hasFocus(),
    viewport: viewport(),
    focusedChildFrame: focusedChildFrame(),
    interaction: request.includeInteraction ? interaction() : null,
  }
}
