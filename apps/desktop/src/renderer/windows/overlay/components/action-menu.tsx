import {
  AppWindow,
  FilePenLine,
  Languages,
  Lightbulb,
  ListCollapse,
  MessageCircleQuestion,
  MoveHorizontal,
  Shrink,
  TextCursorInput,
  WandSparkles,
} from 'lucide-react'
import { Fragment, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@renderer/components/ui/button'
import { Separator } from '@renderer/components/ui/separator'
import { formatKeyboardShortcut } from '@renderer/lib/keyboard-shortcuts'
import type { AssistantAction, MenuSurfaceViewState } from '@shared/contracts/surface'

import { BrowserExtensionIndicator } from './browser-extension-indicator'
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

  return (
    <SurfaceFrame surfaceId={state.surfaceId} className="menu-surface">
      {state.appName ? (
        state.contextHint === 'browser-extension' ? (
          <div className="surface-context surface-context-browser">
            <div className="surface-context-app">
              <AppWindow aria-hidden="true" />
              <span className="surface-context-name">{state.appName}</span>
            </div>
            <BrowserExtensionIndicator
              surfaceId={state.surfaceId}
              className="surface-context-source"
            />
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
