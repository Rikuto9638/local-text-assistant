import { Puzzle } from 'lucide-react'
import { useRef } from 'react'
import { useTranslation } from 'react-i18next'

import { Tooltip, TooltipContent, TooltipTrigger } from '@renderer/components/ui/tooltip'
import { cn } from '@renderer/lib/utils'

const regionPadding = 12
const openingRegionWidth = 340
const openingRegionVerticalSpace = 96

export function BrowserExtensionIndicator({
  surfaceId,
  className,
}: {
  surfaceId: string
  className?: string
}): React.JSX.Element {
  const { t } = useTranslation()
  const triggerRef = useRef<HTMLSpanElement>(null)

  const updateRegion = (open: boolean): void => {
    if (!open) {
      return
    }
    const bounds = triggerRef.current?.getBoundingClientRect()
    if (!bounds) {
      return
    }
    const x = Math.max(0, Math.floor(bounds.left + bounds.width / 2 - openingRegionWidth / 2))
    const y = Math.max(0, Math.floor(bounds.top - openingRegionVerticalSpace))
    const right = Math.min(window.innerWidth, x + openingRegionWidth)
    const bottom = Math.min(
      window.innerHeight,
      Math.ceil(bounds.bottom + openingRegionVerticalSpace),
    )
    void renderer.surface.setRegions({
      surfaceId,
      regions: [{ x, y, width: right - x, height: bottom - y }],
    })
  }

  const finishTransition = (open: boolean): void => {
    if (!open) {
      void renderer.surface.setRegions({ surfaceId, regions: [] })
      return
    }
    const tooltip = document.querySelector<HTMLElement>('[data-slot="tooltip-content"]')
    if (!tooltip) {
      return
    }
    const bounds = tooltip.getBoundingClientRect()
    const x = Math.max(0, Math.floor(bounds.x - regionPadding))
    const y = Math.max(0, Math.floor(bounds.y - regionPadding))
    const right = Math.min(window.innerWidth, Math.ceil(bounds.right + regionPadding))
    const bottom = Math.min(window.innerHeight, Math.ceil(bounds.bottom + regionPadding))
    void renderer.surface.setRegions({
      surfaceId,
      regions: [{ x, y, width: right - x, height: bottom - y }],
    })
  }

  return (
    <Tooltip onOpenChange={updateRegion} onOpenChangeComplete={finishTransition}>
      <TooltipTrigger
        render={
          <span
            ref={triggerRef}
            className={cn('browser-extension-indicator', className)}
            aria-label={t('overlay.context.browserExtensionActive')}
          >
            <Puzzle aria-hidden="true" />
          </span>
        }
      />
      <TooltipContent side="top" align="center">
        {t('overlay.context.browserExtensionActive')}
      </TooltipContent>
    </Tooltip>
  )
}
