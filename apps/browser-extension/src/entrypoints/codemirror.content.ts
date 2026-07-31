type Activity = 'textChanged' | 'selectionChanged' | 'viewportChanged' | 'focusChanged'
type SelectionRange = { anchor: number; head: number; assoc?: number }
type EditorView = {
  dom: HTMLElement
  hasFocus: boolean
  state: {
    doc: { toString(): string }
    selection: { ranges: readonly SelectionRange[] }
    readOnly: boolean
  }
  coordsAtPos(position: number, side?: number): DOMRect | null
}
type EditorViewApi = { findFromDOM(dom: HTMLElement): EditorView | null }

const activityEvent = 'local-text-assistant:codemirror-activity'
const requestEvent = 'local-text-assistant:codemirror-request'
const source = 'local-text-assistant'
const version = 1
const editorIdAttribute = 'data-local-text-assistant-codemirror-id'
const ids = new WeakMap<EditorView, string>()
const versions = new WeakMap<EditorView, { value: string; version: number }>()

function emit(name: string, value: Record<string, unknown>): void {
  dispatchEvent(
    new CustomEvent(name, {
      detail: JSON.stringify({ source, version, ...value }),
    }),
  )
}

function id(view: EditorView): string {
  const current = ids.get(view)
  if (current) return current
  const created = crypto.randomUUID()
  ids.set(view, created)
  return created
}

function modelVersion(view: EditorView, value: string): number {
  const current = versions.get(view)
  if (current?.value === value) return current.version
  const next = (current?.version ?? 0) + 1
  versions.set(view, { value, version: next })
  return next
}

function views(): EditorView[] {
  const page = globalThis as typeof globalThis & {
    EditorView?: EditorViewApi
    CodeMirror?: { EditorView?: EditorViewApi }
  }
  const api = page.EditorView ?? page.CodeMirror?.EditorView
  if (!api || typeof api.findFromDOM !== 'function') return []
  const found: EditorView[] = []
  document.querySelectorAll<HTMLElement>('.cm-editor').forEach((host) => {
    try {
      const view = api.findFromDOM(host)
      if (view && !found.includes(view)) found.push(view)
    } catch {
      // A CodeMirror-like DOM without the public CM6 view is unsupported.
    }
  })
  return found
}

function point(value: { left: number; top: number; right: number; bottom: number } | null) {
  return value
    ? {
        x: value.left,
        y: value.top,
        width: Math.max(1, value.right - value.left),
        height: value.bottom - value.top,
      }
    : null
}

function snapshot(view: EditorView, activity: Activity): void {
  const editorId = id(view)
  view.dom.setAttribute(editorIdAttribute, editorId)
  const ranges = view.state.selection.ranges
  const selection = ranges.length === 1 ? ranges[0]! : null
  const start = selection ? Math.min(selection.anchor, selection.head) : 0
  const end = selection ? Math.max(selection.anchor, selection.head) : 0
  const startRect = selection ? point(view.coordsAtPos(start)) : null
  const endRect = selection ? point(view.coordsAtPos(end)) : null
  const caretRect = selection
    ? point(view.coordsAtPos(selection.head, selection.assoc || undefined))
    : null
  const bounds = view.dom.getBoundingClientRect()
  const value = view.state.doc.toString()
  emit(activityEvent, {
    kind: 'snapshot',
    activity,
    editorId,
    value,
    selectionStart: start,
    selectionEnd: end,
    modelVersion: modelVersion(view, value),
    readOnly: view.state.readOnly,
    focused: view.hasFocus,
    singleSelection: selection !== null,
    bounds: { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height },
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

function scan(activity: Activity): void {
  views().forEach((view) => snapshot(view, activity))
}

export default defineContentScript({
  matches: ['<all_urls>'],
  allFrames: true,
  matchAboutBlank: true,
  world: 'MAIN',
  main() {
    const schedule = (activity: Activity): void => {
      requestAnimationFrame(() => scan(activity))
    }
    addEventListener('input', () => schedule('textChanged'), true)
    addEventListener('selectionchange', () => schedule('selectionChanged'))
    addEventListener('pointerup', () => schedule('selectionChanged'), true)
    addEventListener('keyup', () => schedule('selectionChanged'), true)
    addEventListener('focusin', () => schedule('focusChanged'), true)
    addEventListener('focusout', () => schedule('focusChanged'), true)
    addEventListener('scroll', () => schedule('viewportChanged'), true)
    addEventListener('resize', () => schedule('viewportChanged'))
    new MutationObserver((records) => {
      if (
        records.some((record) => {
          const target =
            record.target instanceof Element ? record.target : record.target.parentElement
          return target?.closest('.cm-editor')
        })
      )
        schedule('textChanged')
    }).observe(document, { childList: true, characterData: true, subtree: true })
    addEventListener(requestEvent, () => scan('selectionChanged'))
    scan('focusChanged')
  },
})
