import { useLayoutEffect, useRef, type RefObject } from 'react'

export function useRenderedSize(
  surfaceId: string,
  onRendered?: () => void,
): RefObject<HTMLDivElement | null> {
  const contentRef = useRef<HTMLDivElement>(null)
  const lastMeasurement = useRef<string | null>(null)
  const onRenderedRef = useRef(onRendered)

  useLayoutEffect(() => {
    onRenderedRef.current = onRendered
  }, [onRendered])

  useLayoutEffect(() => {
    const element = contentRef.current
    if (!element) {
      return
    }

    const reportSize = (): void => {
      const bounds = element.getBoundingClientRect()
      const width = Math.ceil(bounds.width)
      const height = Math.ceil(bounds.height)
      const measurement = `${surfaceId}:${width}:${height}`
      if (lastMeasurement.current === measurement) {
        return
      }

      lastMeasurement.current = measurement
      void renderer.surface
        .rendered({ surfaceId, width, height })
        .then((placement) => {
          if (!placement) {
            return
          }
          element.style.left = `${placement.x}px`
          element.style.top = `${placement.y}px`
          element.style.visibility = 'visible'
          onRenderedRef.current?.()
        })
        .catch((error: unknown) => {
          console.error(`Could not report the rendered size for surface ${surfaceId}.`, error)
        })
    }

    reportSize()
    const observer = new ResizeObserver(reportSize)
    observer.observe(element)
    return () => observer.disconnect()
  }, [surfaceId])

  return contentRef
}
