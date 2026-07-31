import type {
  BrowserContextInspectResult,
  BrowserCssRect,
  BrowserFrameGeometry,
  BrowserEditApplyResult,
  BrowserEditOperation,
  BrowserEditPrepareResult,
} from '@local-text-assistant/protocols/providers/browser'
import type {
  ContextCaptureError,
  ContextInspection,
  ForegroundEvidence,
  PhysicalPoint,
  PhysicalRect,
} from '@shared/contracts/context'
import type { BrowserCapture, ProviderTarget } from './providers/types'
import { chooseContextAnchor } from './overlay/positioning'

export type InteractionState = {
  selection: ContextInspection['selection']
  editor: {
    isEditable: boolean
    contentStatus: ContextInspection['input']['contentStatus']
    caretPosition: ContextInspection['input']['caretPosition']
  }
  anchor: PhysicalRect
  workArea: PhysicalRect
  appName: string
}

export type InteractionContext =
  | (InteractionState & {
      kind: 'native-application'
      inspection: ContextInspection
    })
  | (InteractionState & {
      kind: 'browser-page'
      activationId: string
      target: Extract<ProviderTarget, { kind: 'browser-page' }>
    })

type SessionLifecycle = {
  onInvalidated(listener: () => void): () => void
  release(): void
}

export type NativeInteractionSession = SessionLifecycle & {
  readonly kind: 'native-application'
  readonly context: Extract<InteractionContext, { kind: 'native-application' }>
}

export type BrowserInteractionSession = SessionLifecycle & {
  readonly kind: 'browser-page'
  readonly context: Extract<InteractionContext, { kind: 'browser-page' }>
  captureContext(): Promise<BrowserCapture>
  prepareEdit(operation: BrowserEditOperation): Promise<BrowserEditPrepareResult>
  applyTextEdit(text: string): Promise<BrowserEditApplyResult>
}

export type InteractionSession = NativeInteractionSession | BrowserInteractionSession

export type InteractionInspectionResult =
  { ok: true; session: InteractionSession } | { ok: false; error: ContextCaptureError }

export interface InteractionInspectionPort {
  inspectInteraction(activationId: string): Promise<InteractionInspectionResult>
}

type MutableRect = { x: number; y: number; width: number; height: number }

const viewportTolerance = 16

function intersect(left: MutableRect, right: MutableRect): MutableRect | null {
  const x = Math.max(left.x, right.x)
  const y = Math.max(left.y, right.y)
  const rightEdge = Math.min(left.x + left.width, right.x + right.width)
  const bottom = Math.min(left.y + left.height, right.y + right.height)
  return rightEdge > x && bottom > y ? { x, y, width: rightEdge - x, height: bottom - y } : null
}

function viewportRect(frame: BrowserFrameGeometry): MutableRect {
  const viewport = frame.viewport.visualViewport
  return {
    x: viewport.offsetLeft,
    y: viewport.offsetTop,
    width: viewport.width,
    height: viewport.height,
  }
}

function scale(frame: BrowserFrameGeometry): number {
  return frame.viewport.devicePixelRatio * frame.viewport.visualViewport.scale
}

function mapRect(
  input: BrowserCssRect,
  frames: readonly BrowserFrameGeometry[],
  viewportBounds: PhysicalRect,
): PhysicalRect | null {
  let value: MutableRect | null = intersect(input, viewportRect(frames.at(-1)!))
  if (!value) {
    return null
  }

  for (let index = frames.length - 1; index > 0; index -= 1) {
    const child = frames[index]!
    const parent = frames[index - 1]!
    const iframe = parent.focusedChildFrame
    if (!iframe || iframe.transformed) {
      return null
    }
    const ratio = scale(child) / scale(parent)
    value = {
      x:
        iframe.bounds.x +
        iframe.clientLeft +
        (value.x - child.viewport.visualViewport.offsetLeft) * ratio,
      y:
        iframe.bounds.y +
        iframe.clientTop +
        (value.y - child.viewport.visualViewport.offsetTop) * ratio,
      width: value.width * ratio,
      height: value.height * ratio,
    }
    value = intersect(value, viewportRect(parent))
    if (!value) {
      return null
    }
  }

  const top = frames[0]!
  const topScale = scale(top)
  const mapped = {
    x: viewportBounds.x + (value.x - top.viewport.visualViewport.offsetLeft) * topScale,
    y: viewportBounds.y + (value.y - top.viewport.visualViewport.offsetTop) * topScale,
    width: value.width * topScale,
    height: value.height * topScale,
  }
  const clipped = intersect(mapped, viewportBounds)
  if (!clipped) {
    return null
  }
  return {
    x: Math.round(clipped.x),
    y: Math.round(clipped.y),
    width: Math.max(1, Math.round(clipped.width)),
    height: Math.max(1, Math.round(clipped.height)),
  }
}

function distanceSquared(point: PhysicalPoint, rect: PhysicalRect): number {
  const x = Math.max(rect.x, Math.min(point.x, rect.x + rect.width))
  const y = Math.max(rect.y, Math.min(point.y, rect.y + rect.height))
  return (point.x - x) ** 2 + (point.y - y) ** 2
}

export function mapBrowserInteraction(
  inspection: BrowserContextInspectResult,
  foreground: ForegroundEvidence,
): InteractionState {
  const viewportBounds = foreground.focusedDocumentBounds
  if (!viewportBounds) {
    throw new Error('The focused browser document bounds are unavailable.')
  }
  const top = inspection.frames[0]
  const target = inspection.frames.at(-1)
  if (!top || !target || top.frameId !== 0) {
    throw new Error('The browser frame chain is incomplete.')
  }
  if (
    target.frameId !== inspection.target.frameId ||
    target.documentId !== inspection.target.documentId ||
    target.revision !== inspection.target.revision ||
    inspection.frames.some(
      (frame, index) => index > 0 && frame.parentFrameId !== inspection.frames[index - 1]!.frameId,
    )
  ) {
    throw new Error('The browser frame chain changed during inspection.')
  }
  if (
    Math.abs(top.viewport.width * top.viewport.devicePixelRatio - viewportBounds.width) >
      viewportTolerance ||
    Math.abs(top.viewport.height * top.viewport.devicePixelRatio - viewportBounds.height) >
      viewportTolerance
  ) {
    throw new Error('The browser viewport does not match the focused renderer bounds.')
  }
  if (inspection.frames.slice(0, -1).some((frame) => frame.focusedChildFrame?.transformed)) {
    throw new Error('A transformed browser frame cannot be mapped reliably.')
  }

  const selectionRects = inspection.interaction.selection.rectangles
    .map((rect) => mapRect(rect, inspection.frames, viewportBounds))
    .filter((rect): rect is PhysicalRect => rect !== null)
  const caret = inspection.interaction.focusedElement.caretRect
    ? mapRect(inspection.interaction.focusedElement.caretRect, inspection.frames, viewportBounds)
    : null
  const focused = inspection.interaction.focusedElement.bounds
    ? mapRect(inspection.interaction.focusedElement.bounds, inspection.frames, viewportBounds)
    : null
  const anchor =
    selectionRects.reduce<PhysicalRect | null>(
      (nearest, candidate) =>
        !nearest ||
        distanceSquared(foreground.triggerPoint, candidate) <
          distanceSquared(foreground.triggerPoint, nearest)
          ? candidate
          : nearest,
      null,
    ) ??
    caret ??
    focused
  if (!anchor) {
    throw new Error('The browser interaction geometry is not visible.')
  }

  return {
    selection: {
      status: inspection.interaction.selection.status,
      hasMeaningfulText: inspection.interaction.selection.hasMeaningfulText,
      rectangles: selectionRects,
    },
    editor: {
      isEditable: inspection.interaction.focusedElement.isEditable,
      contentStatus: inspection.interaction.focusedElement.contentStatus,
      caretPosition: inspection.interaction.focusedElement.caretPosition,
    },
    anchor,
    workArea: foreground.display.workArea,
    appName: foreground.window.appName || foreground.window.title,
  }
}

export function nativeInteraction(
  inspection: ContextInspection,
): Extract<InteractionContext, { kind: 'native-application' }> {
  return {
    kind: 'native-application',
    inspection,
    selection: inspection.selection,
    editor: {
      isEditable: inspection.focusedControl.isEditable,
      contentStatus: inspection.input.contentStatus,
      caretPosition: inspection.input.caretPosition,
    },
    anchor: chooseContextAnchor(inspection),
    workArea: inspection.display.workArea,
    appName: inspection.window.appName || inspection.window.title,
  }
}
