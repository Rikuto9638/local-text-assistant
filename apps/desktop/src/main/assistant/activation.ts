import { screen } from 'electron'
import { randomUUID } from 'node:crypto'

import type { GlobalShortcutService } from './shortcuts'
import { pointAnchor } from './overlay/positioning'
import type { ContextInspection, PhysicalRect } from '@shared/contracts/context'
import type { PersistedSettings, ShortcutId } from '@shared/contracts/settings'
import type { ActionGroup } from '@shared/contracts/surface'
import type { AssistantSettings, IntegrationHealthPort } from './dependencies'
import type { ActivationSurfacePort, ContextInspectionPort } from './actions/ports'

const activationShortcutId = 'assistant.activate' satisfies ShortcutId

function currentPointerRect(): PhysicalRect {
  const point = screen.dipToScreenPoint(screen.getCursorScreenPoint())
  return pointAnchor(point)
}

function createActionGroups(
  inspection: ContextInspection,
  settings: PersistedSettings,
): ActionGroup[] {
  if (inspection.selection.status === 'unavailable') {
    return []
  }

  const hasSelection =
    inspection.selection.status === 'present' && inspection.selection.hasMeaningfulText
  const groups: ActionGroup[] = []

  if (hasSelection && inspection.focusedControl.isEditable) {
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

  if (inspection.focusedControl.isEditable && settings.assistant.features.writingAssistance) {
    groups.push({
      kind: 'writing',
      actions:
        inspection.input.contentStatus === 'empty'
          ? ['draft']
          : [
              'polish',
              'translate',
              'expand',
              'shorten',
              ...(inspection.input.caretPosition === 'end' ? (['continue'] as const) : []),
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
    private readonly context: ContextInspectionPort,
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
      const result = await this.context.inspectContext(activationId)
      if (this.disposed || generation !== this.generation) {
        return
      }
      if (!result.ok) {
        console.error(`[context capture] ${result.error.code}: ${result.error.debugMessage}`)
        this.surfaces.showError(result.error.code, pointAnchor(result.error.triggerPoint))
        return
      }

      const inspection = result.inspection
      if (inspection.selection.status === 'unavailable') {
        this.surfaces.showError('contextUnavailable', pointAnchor(inspection.triggerPoint))
        return
      }
      if (
        inspection.selection.status === 'empty' &&
        inspection.focusedControl.isEditable &&
        inspection.input.contentStatus === 'unknown'
      ) {
        this.surfaces.showError('contextUnavailable', pointAnchor(inspection.triggerPoint))
        return
      }

      const settings = this.settings.getSnapshot()
      const groups = createActionGroups(inspection, settings)
      if (groups.length > 0) {
        this.surfaces.showMenu(inspection, groups)
        return
      }

      const hasSelection = inspection.selection.hasMeaningfulText
      this.surfaces.showError(
        !hasSelection && !inspection.focusedControl.isEditable
          ? 'noAvailableContext'
          : 'featureDisabled',
        pointAnchor(inspection.triggerPoint),
      )
    } catch (error) {
      console.error('Could not activate the assistant.', error)
      this.surfaces.showError('automationFailed', currentPointerRect())
    }
  }
}
