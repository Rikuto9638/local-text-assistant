import { editorChanged, removeCodeMirrorSnapshot, updateCodeMirrorSnapshot } from './editors'
import { documentChanged } from './revision'

const activityEvent = 'local-text-assistant:codemirror-activity'
const source = 'local-text-assistant'
const version = 1

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

function keys(value: Record<string, unknown>, expected: readonly string[]): boolean {
  return (
    Object.keys(value).length === expected.length &&
    expected.every((key) => Object.hasOwn(value, key))
  )
}

function detail(event: Event): Record<string, unknown> | null {
  if (!(event instanceof CustomEvent) || typeof event.detail !== 'string') return null
  try {
    return record(JSON.parse(event.detail))
  } catch {
    return null
  }
}

function rect(value: unknown): value is { x: number; y: number; width: number; height: number } {
  const candidate = record(value)
  return (
    candidate !== null &&
    Object.keys(candidate).length === 4 &&
    ['x', 'y', 'width', 'height'].every(
      (key) => typeof candidate[key] === 'number' && Number.isFinite(candidate[key]),
    ) &&
    Number(candidate.width) >= 0 &&
    Number(candidate.height) >= 0
  )
}

addEventListener(activityEvent, (event) => {
  const value = detail(event)
  if (
    !value ||
    value.source !== source ||
    value.version !== version ||
    typeof value.editorId !== 'string' ||
    typeof value.kind !== 'string'
  )
    return
  if (value.kind === 'removed') {
    if (!keys(value, ['source', 'version', 'kind', 'editorId'])) return
    if (removeCodeMirrorSnapshot(value.editorId)) editorChanged()
    return
  }
  if (
    value.kind !== 'snapshot' ||
    !keys(value, [
      'source',
      'version',
      'kind',
      'activity',
      'editorId',
      'value',
      'selectionStart',
      'selectionEnd',
      'modelVersion',
      'readOnly',
      'bounds',
      'caretRect',
      'selectionRects',
      'focused',
      'singleSelection',
    ]) ||
    !['textChanged', 'selectionChanged', 'viewportChanged', 'focusChanged'].includes(
      String(value.activity),
    ) ||
    typeof value.value !== 'string' ||
    !Number.isInteger(value.selectionStart) ||
    Number(value.selectionStart) < 0 ||
    !Number.isInteger(value.selectionEnd) ||
    Number(value.selectionEnd) < 0 ||
    !Number.isInteger(value.modelVersion) ||
    Number(value.modelVersion) < 0 ||
    typeof value.readOnly !== 'boolean' ||
    typeof value.focused !== 'boolean' ||
    typeof value.singleSelection !== 'boolean' ||
    !rect(value.bounds) ||
    !(value.caretRect === null || rect(value.caretRect)) ||
    !Array.isArray(value.selectionRects) ||
    !value.selectionRects.every(rect)
  )
    return
  const changed = updateCodeMirrorSnapshot({
    editorId: value.editorId,
    value: value.value,
    selectionStart: Number(value.selectionStart),
    selectionEnd: Number(value.selectionEnd),
    modelVersion: Number(value.modelVersion),
    readOnly: value.readOnly,
    bounds: value.bounds,
    caretRect: value.caretRect,
    selectionRects: value.selectionRects,
    focused: value.focused,
    singleSelection: value.singleSelection,
  })
  if (!changed) return
  if (value.focused) editorChanged()
  else documentChanged()
})
