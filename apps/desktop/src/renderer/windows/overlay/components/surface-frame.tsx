import type { PropsWithChildren } from 'react'

import { cn } from '@renderer/lib/utils'

import { useRenderedSize } from '../hooks/use-rendered-size'

type SurfaceFrameProps = PropsWithChildren<{
  surfaceId: string
  className: string
  onRendered?: () => void
}>

export function SurfaceFrame({
  surfaceId,
  className,
  onRendered,
  children,
}: SurfaceFrameProps): React.JSX.Element {
  const contentRef = useRenderedSize(surfaceId, onRendered)

  return (
    <div ref={contentRef} className="surface-host">
      <div className={cn('surface-card', className)}>{children}</div>
    </div>
  )
}
