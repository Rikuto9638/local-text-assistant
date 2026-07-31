import {
  AppWindow,
  FilePenLine,
  Languages,
  Lightbulb,
  ListCollapse,
  MessageCircleQuestion,
  MoveHorizontal,
  Puzzle,
  Shrink,
  TextCursorInput,
  WandSparkles,
} from 'lucide-react'
import { Fragment, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@renderer/components/ui/button'
import { Separator } from '@renderer/components/ui/separator'
import { Tooltip, TooltipContent, TooltipTrigger } from '@renderer/components/ui/tooltip'
import { formatKeyboardShortcut } from '@renderer/lib/keyboard-shortcuts'
import type { AssistantAction, MenuSurfaceViewState } from '@shared/contracts/surface'

import { SurfaceFrame } from './surface-frame'

const actionIcons = {
  polish: WandSparkles,
  translate: Languages,
  shorten: Shrink,
  expand: MoveHorizontal,
  explain: Lightbulb,
  summarize: ListCollapse,
  ask: MessageCircleQuestion,
  draft: FilePenLine,
  continue: TextCursorInput,
} satisfies Record<AssistantAction, typeof Lightbulb>

const tooltipRegionPadding = 12
const tooltipOpeningRegionWidth = 340
const tooltipOpeningRegionVerticalSpace = 96

export function ActionMenu({ state }: { state: MenuSurfaceViewState }): React.JSX.Element {
  const { t } = useTranslation()
  const [pending, setPending] = useState(false)

  const runAction = (action: AssistantAction): void => {
    if (pending) {
      return
    }

    setPending(true)
    void renderer.surface
      .runAction({ surfaceId: state.surfaceId, action })
      .catch((error: unknown) => {
        console.error(`Could not run the ${action} assistant action.`, error)
        setPending(false)
      })
  }

  const updateTooltipRegion = (open: boolean): void => {
    if (!open) {
      return
    }

    const trigger = document.querySelector<HTMLElement>('.surface-context-source')
    if (!trigger) {
      return
    }
    const triggerBounds = trigger.getBoundingClientRect()
    const x = Math.max(
      0,
      Math.floor(triggerBounds.left + triggerBounds.width / 2 - tooltipOpeningRegionWidth / 2),
    )
    const y = Math.max(0, Math.floor(triggerBounds.top - tooltipOpeningRegionVerticalSpace))
    const right = Math.min(window.innerWidth, x + tooltipOpeningRegionWidth)
    const bottom = Math.min(
      window.innerHeight,
      Math.ceil(triggerBounds.bottom + tooltipOpeningRegionVerticalSpace),
    )
    void renderer.surface.setRegions({
      surfaceId: state.surfaceId,
      regions: [{ x, y, width: right - x, height: bottom - y }],
    })
  }

  const finishTooltipTransition = (open: boolean): void => {
    if (!open) {
      void renderer.surface.setRegions({ surfaceId: state.surfaceId, regions: [] })
      return
    }

    const tooltip = document.querySelector<HTMLElement>('[data-slot="tooltip-content"]')
    if (!tooltip) {
      return
    }
    const bounds = tooltip.getBoundingClientRect()
    const x = Math.max(0, Math.floor(bounds.x - tooltipRegionPadding))
    const y = Math.max(0, Math.floor(bounds.y - tooltipRegionPadding))
    const right = Math.min(window.innerWidth, Math.ceil(bounds.right + tooltipRegionPadding))
    const bottom = Math.min(window.innerHeight, Math.ceil(bounds.bottom + tooltipRegionPadding))
    void renderer.surface.setRegions({
      surfaceId: state.surfaceId,
      regions: [{ x, y, width: right - x, height: bottom - y }],
    })
  }

  return (
    <SurfaceFrame surfaceId={state.surfaceId} className="menu-surface">
      {state.appName ? (
        state.contextHint === 'browser-extension' ? (
          <div className="surface-context surface-context-browser">
            <div className="surface-context-app">
              <AppWindow aria-hidden="true" />
              <span className="surface-context-name">{state.appName}</span>
            </div>
            <Tooltip
              onOpenChange={updateTooltipRegion}
              onOpenChangeComplete={finishTooltipTransition}
            >
              <TooltipTrigger
                render={
                  <span
                    className="surface-context-source"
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
          </div>
        ) : (
          <div className="surface-context">
            <AppWindow aria-hidden="true" />
            <span>{state.appName}</span>
          </div>
        )
      ) : null}
      <div className="action-list">
        {state.groups.map((group, groupIndex) => (
          <Fragment key={group.kind}>
            {groupIndex > 0 ? <Separator className="action-separator" /> : null}
            <div className="action-group">
              {group.actions.map((action) => {
                const Icon = actionIcons[action]
                const shortcut = state.actionShortcuts[action]
                return (
                  <Button
                    key={action}
                    variant="ghost"
                    className="action-button"
                    aria-current={state.selectedAction === action}
                    data-keyboard-selected={state.selectedAction === action}
                    disabled={pending}
                    onClick={() => runAction(action)}
                  >
                    <Icon />
                    <span className="action-label">{t(`overlay.actions.${action}`)}</span>
                    {shortcut ? (
                      <kbd className="action-shortcut">{formatKeyboardShortcut(shortcut)}</kbd>
                    ) : null}
                  </Button>
                )
              })}
            </div>
          </Fragment>
        ))}
      </div>
    </SurfaceFrame>
  )
}
