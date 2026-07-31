type Disposable = { dispose(): void }
type Position = { lineNumber: number; column: number }
type Selection = {
  startLineNumber: number
  startColumn: number
  endLineNumber: number
  endColumn: number
  getStartPosition(): Position
  getEndPosition(): Position
}
type Model = {
  getValue(): string
  getVersionId(): number
  getOffsetAt(position: Position): number
}
type MonacoEditor = {
  getId(): string
  getContainerDomNode(): HTMLElement
  getModel(): Model | null
  getSelections(): Selection[] | null
  getRawOptions(): { readOnly?: boolean }
  getScrolledVisiblePosition(
    position: Position,
  ): { top: number; left: number; height: number } | null
  hasTextFocus(): boolean
  onDidChangeModelContent(listener: () => void): Disposable
  onDidChangeCursorSelection(listener: () => void): Disposable
  onDidScrollChange(listener: () => void): Disposable
  onDidLayoutChange(listener: () => void): Disposable
  onDidFocusEditorText(listener: () => void): Disposable
  onDidBlurEditorText(listener: () => void): Disposable
  onDidDispose(listener: () => void): Disposable
}
type MonacoApi = { editor: { getEditors(): MonacoEditor[] } }

const activityEvent = 'local-text-assistant:monaco-activity'
const requestEvent = 'local-text-assistant:monaco-request'
const bridgeVersion = 1
const source = 'local-text-assistant'
const editorIdAttribute = 'data-local-text-assistant-monaco-id'
const subscriptions = new Map<string, Disposable[]>()

function emit(name: string, value: Record<string, unknown>): void {
  dispatchEvent(
    new CustomEvent(name, {
      detail: JSON.stringify({ source, version: bridgeVersion, ...value }),
    }),
  )
}

function editors(): MonacoEditor[] {
  const api = (globalThis as typeof globalThis & { monaco?: MonacoApi }).monaco
  try {
    return api?.editor.getEditors() ?? []
  } catch {
    return []
  }
}

function point(editor: MonacoEditor, position: Position) {
  const visible = editor.getScrolledVisiblePosition(position)
  if (!visible) return null
  const bounds = editor.getContainerDomNode().getBoundingClientRect()
  return {
    x: bounds.left + visible.left,
    y: bounds.top + visible.top,
    width: 1,
    height: visible.height,
  }
}

function snapshot(editor: MonacoEditor, activity = 'selectionChanged'): void {
  const editorId = editor.getId()
  editor.getContainerDomNode().setAttribute(editorIdAttribute, editorId)
  const model = editor.getModel()
  const selections = editor.getSelections()
  if (!model || !selections) {
    emit(activityEvent, { kind: 'removed', editorId })
    return
  }
  const selection = selections.length === 1 ? selections[0]! : null
  const start = selection ? model.getOffsetAt(selection.getStartPosition()) : 0
  const end = selection ? model.getOffsetAt(selection.getEndPosition()) : 0
  const caretRect = selection ? point(editor, selection.getEndPosition()) : null
  const startRect = selection ? point(editor, selection.getStartPosition()) : null
  const endRect = selection ? point(editor, selection.getEndPosition()) : null
  const container = editor.getContainerDomNode().getBoundingClientRect()
  emit(activityEvent, {
    kind: 'snapshot',
    activity,
    editorId,
    value: model.getValue(),
    selectionStart: start,
    selectionEnd: end,
    modelVersion: model.getVersionId(),
    readOnly: Boolean(editor.getRawOptions().readOnly),
    focused: editor.hasTextFocus(),
    singleSelection: selection !== null,
    bounds: { x: container.x, y: container.y, width: container.width, height: container.height },
    caretRect,
    selectionRects:
      start === end || !startRect || !endRect
        ? []
        : [
            {
              x: Math.min(startRect.x, endRect.x),
              y: Math.min(startRect.y, endRect.y),
              width: Math.max(startRect.x, endRect.x) - Math.min(startRect.x, endRect.x) + 1,
              height:
                Math.max(startRect.y + startRect.height, endRect.y + endRect.height) -
                Math.min(startRect.y, endRect.y),
            },
          ],
  })
}

function subscribe(editor: MonacoEditor): void {
  const id = editor.getId()
  if (subscriptions.has(id)) return
  subscriptions.set(id, [
    editor.onDidChangeModelContent(() => snapshot(editor, 'textChanged')),
    editor.onDidChangeCursorSelection(() => snapshot(editor, 'selectionChanged')),
    editor.onDidScrollChange(() => snapshot(editor, 'viewportChanged')),
    editor.onDidLayoutChange(() => snapshot(editor, 'viewportChanged')),
    editor.onDidFocusEditorText(() => snapshot(editor, 'focusChanged')),
    editor.onDidBlurEditorText(() => snapshot(editor, 'focusChanged')),
    editor.onDidDispose(() => {
      editor.getContainerDomNode().removeAttribute(editorIdAttribute)
      subscriptions.get(id)?.forEach((subscription) => subscription.dispose())
      subscriptions.delete(id)
      emit(activityEvent, { kind: 'removed', editorId: id })
    }),
  ])
  snapshot(editor)
}

function scan(): void {
  editors().forEach(subscribe)
}

export default defineContentScript({
  matches: ['<all_urls>'],
  allFrames: true,
  matchAboutBlank: true,
  world: 'MAIN',
  main() {
    const refresh = (): void => scan()
    addEventListener('focusin', refresh, true)
    addEventListener('pointerdown', refresh, true)
    new MutationObserver((records) => {
      if (
        records.some((record) =>
          [...record.addedNodes].some(
            (node) =>
              node instanceof Element &&
              (node.matches('.monaco-editor') || node.querySelector('.monaco-editor')),
          ),
        )
      ) {
        scan()
      }
    }).observe(document, { childList: true, subtree: true })
    addEventListener(requestEvent, scan)
    scan()
  },
})
