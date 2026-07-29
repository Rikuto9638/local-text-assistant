import type { ContextInspection, PhysicalPoint, PhysicalRect } from '@shared/contracts/context'

export function pointAnchor(point: PhysicalPoint): PhysicalRect {
  return { ...point, width: 1, height: 1 }
}

function distanceSquared(point: PhysicalPoint, rect: PhysicalRect): number {
  const nearestX = Math.max(rect.x, Math.min(point.x, rect.x + rect.width))
  const nearestY = Math.max(rect.y, Math.min(point.y, rect.y + rect.height))
  return (point.x - nearestX) ** 2 + (point.y - nearestY) ** 2
}

function containsPoint(rect: PhysicalRect, point: PhysicalPoint): boolean {
  return (
    point.x >= rect.x &&
    point.x < rect.x + rect.width &&
    point.y >= rect.y &&
    point.y < rect.y + rect.height
  )
}

function intersects(first: PhysicalRect, second: PhysicalRect): boolean {
  return (
    first.x < second.x + second.width &&
    first.x + first.width > second.x &&
    first.y < second.y + second.height &&
    first.y + first.height > second.y
  )
}

function isReliableCaretRect(inspection: ContextInspection, rect: PhysicalRect): boolean {
  const scaleFactor = inspection.display.scaleFactor
  const maximumWidth = Math.max(1, Math.round(8 * scaleFactor))
  const maximumHeight = Math.max(1, Math.round(64 * scaleFactor))

  if (
    rect.width < 0 ||
    rect.height <= 0 ||
    rect.width > maximumWidth ||
    rect.height > maximumHeight
  ) {
    return false
  }

  const controlBounds = inspection.focusedControl.bounds
  return !controlBounds || intersects(rect, controlBounds)
}

function syntheticCaretAnchor(inspection: ContextInspection, rect: PhysicalRect): PhysicalRect {
  const scaleFactor = inspection.display.scaleFactor
  const horizontalInset = Math.max(1, Math.round(10 * scaleFactor))
  const verticalInset = Math.max(1, Math.round(8 * scaleFactor))
  const caretHeight = Math.max(1, Math.round(20 * scaleFactor))
  const y = rect.y + Math.min(verticalInset, Math.max(0, rect.height - 1))

  return {
    x: rect.x + Math.min(horizontalInset, Math.max(0, rect.width - 1)),
    y,
    width: 1,
    height: Math.min(caretHeight, Math.max(1, rect.y + rect.height - y)),
  }
}

export function chooseContextAnchor(inspection: ContextInspection): PhysicalRect {
  const rectangles = inspection.selection.rectangles
  const containing = rectangles.find((rect) => containsPoint(rect, inspection.triggerPoint))
  if (containing) {
    return containing
  }

  if (rectangles.length > 0) {
    return (
      rectangles.reduce((nearest, candidate) =>
        distanceSquared(inspection.triggerPoint, candidate) <
        distanceSquared(inspection.triggerPoint, nearest)
          ? candidate
          : nearest,
      ) ??
      rectangles.at(-1) ??
      pointAnchor(inspection.triggerPoint)
    )
  }

  const controlBounds = inspection.focusedControl.bounds
  if (inspection.input.caretRect && isReliableCaretRect(inspection, inspection.input.caretRect)) {
    return inspection.input.caretRect
  }

  if (!controlBounds) {
    return pointAnchor(inspection.triggerPoint)
  }

  if (inspection.input.contentStatus === 'empty') {
    return syntheticCaretAnchor(inspection, controlBounds)
  }

  if (
    inspection.input.contentStatus === 'nonEmpty' &&
    containsPoint(controlBounds, inspection.triggerPoint)
  ) {
    return pointAnchor(inspection.triggerPoint)
  }

  return syntheticCaretAnchor(inspection, controlBounds)
}
