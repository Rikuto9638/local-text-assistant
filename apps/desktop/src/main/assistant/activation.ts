import { screen } from 'electron'
import { randomUUID } from 'node:crypto'

import type { GlobalShortcutService } from './shortcuts'
import { pointAnchor } from './overlay/positioning'
import type { PhysicalRect } from '@shared/contracts/context'
import type { PersistedSettings, ShortcutId } from '@shared/contracts/settings'
import type { ActionGroup } from '@shared/contracts/surface'
import type { AssistantSettings, IntegrationHealthPort } from './dependencies'
import type { ActivationSurfacePort } from './actions/ports'
import type { InteractionContext, InteractionInspectionPort } from './interaction'

const activationShortcutId = 'assistant.activate' satisfies ShortcutId

function currentPointerRect(): PhysicalRect {
  const point = screen.dipToScreenPoint(screen.getCursorScreenPoint())
  return pointAnchor(point)
}

function createActionGroups(
  inspection: InteractionContext,
  settings: PersistedSettings,
): ActionGroup[] {
  if (inspection.selection.status === 'unavailable') {
    return []
  }

  const hasSelection =
    inspection.selection.status === 'present' && inspection.selection.hasMeaningfulText
  const groups: ActionGroup[] = []

  if (hasSelection && inspection.editor.isEditable) {
    if (settings.assistant.features.writingAssistance) {
      groups.push({
        kind: 'writing',
        actions: ['polish', 'translate', 'shorten', 'expand'],
      })
    }
    if (settings.assistant.features.readingAssistance) {
      groups.push({
        kind: 'reading',
        actions: ['explain', 'summarize', 'ask'],
      })
    }
    return groups
  }

  if (hasSelection) {
    if (settings.assistant.features.readingAssistance) {
      groups.push({
        kind: 'reading',
        actions: ['explain', 'translate', 'summarize', 'ask'],
      })
    }
    return groups
  }

  if (inspection.editor.isEditable && settings.assistant.features.writingAssistance) {
    groups.push({
      kind: 'writing',
      actions:
        inspection.editor.contentStatus === 'empty'
          ? ['draft']
          : [
              'polish',
              'translate',
              'expand',
              'shorten',
              ...(inspection.editor.caretPosition === 'end' ? (['continue'] as const) : []),
            ],
    })
  }
  return groups
}

export class AssistantActivationService {
  private generation = 0
  private disposed = false
  private appliedSettingsKey: string | null = null
  private currentSettings: PersistedSettings | null = null
  private shortcutCaptureActive = false

  constructor(
    private readonly integrationHealth: IntegrationHealthPort,
    private readonly context: InteractionInspectionPort,
    private readonly settings: AssistantSettings,
    private readonly shortcuts: GlobalShortcutService,
    private readonly surfaces: ActivationSurfacePort,
  ) {}

  applySettings(settings: PersistedSettings): void {
    this.currentSettings = settings
    const settingsKey = JSON.stringify({
      assistant: settings.assistant,
      shortcuts: settings.shortcuts,
    })
    if (settingsKey === this.appliedSettingsKey) {
      return
    }
    this.appliedSettingsKey = settingsKey
    this.generation += 1
    void this.surfaces
      .dismissCurrent()
      .catch((error) => console.error('Could not dismiss the active assistant surface.', error))
    this.applyActivationShortcut(settings)
  }

  setShortcutCaptureActive(active: boolean): void {
    if (this.disposed || active === this.shortcutCaptureActive) {
      return
    }

    this.shortcutCaptureActive = active
    this.generation += 1
    void this.surfaces
      .dismissCurrent()
      .catch((error) => console.error('Could not dismiss the active assistant surface.', error))

    if (active) {
      this.shortcuts.unregister(activationShortcutId)
      return
    }

    if (this.currentSettings) {
      this.applyActivationShortcut(this.currentSettings)
    }
  }

  private applyActivationShortcut(settings: PersistedSettings): void {
    if (this.shortcutCaptureActive) {
      this.shortcuts.unregister(activationShortcutId)
      return
    }

    const helperState = this.integrationHealth.getState()
    const helperAvailable =
      helperState.status === 'ready' || helperState.errorCode === 'hotkeyUnavailable'
    if (!settings.assistant.enabled || !helperAvailable) {
      this.shortcuts.unregister(activationShortcutId)
      this.integrationHealth.clearIntegrationError('hotkeyUnavailable')
      return
    }

    let registered = false
    try {
      registered = this.shortcuts.register(
        activationShortcutId,
        settings.shortcuts[activationShortcutId],
        () => {
          void this.activate()
        },
      )
    } catch (error) {
      console.error('Could not register the assistant activation shortcut.', error)
    }
    if (!registered) {
      this.integrationHealth.reportIntegrationError('hotkeyUnavailable')
      return
    }
    this.integrationHealth.clearIntegrationError('hotkeyUnavailable')
  }

  dispose(): void {
    this.disposed = true
    this.generation += 1
    this.shortcuts.dispose()
  }

  private async activate(): Promise<void> {
    if (this.disposed) {
      return
    }
    const generation = this.generation
    const activationId = randomUUID()
    try {
      const result = await this.context.inspectInteraction(activationId)
      if (this.disposed || generation !== this.generation) {
        if (result.ok) {
          result.session.release()
        }
        return
      }
      if (!result.ok) {
        console.error(`[context capture] ${result.error.code}: ${result.error.debugMessage}`)
        this.surfaces.showError(result.error.code, pointAnchor(result.error.triggerPoint))
        return
      }

      const session = result.session
      const inspection = session.context
      if (inspection.selection.status === 'unavailable') {
        session.release()
        this.surfaces.showError('contextUnavailable', inspection.anchor)
        return
      }
      if (
        inspection.selection.status === 'empty' &&
        inspection.editor.isEditable &&
        inspection.editor.contentStatus === 'unknown'
      ) {
        session.release()
        this.surfaces.showError('contextUnavailable', inspection.anchor)
        return
      }

      const settings = this.settings.getSnapshot()
      const groups = createActionGroups(inspection, settings)
      if (groups.length > 0) {
        this.surfaces.showMenu(session, groups)
        return
      }

      const hasSelection = inspection.selection.hasMeaningfulText
      session.release()
      this.surfaces.showError(
        !hasSelection && !inspection.editor.isEditable ? 'noAvailableContext' : 'featureDisabled',
        inspection.anchor,
      )
    } catch (error) {
      console.error('Could not activate the assistant.', error)
      this.surfaces.showError('automationFailed', currentPointerRect())
    }
  }
}
