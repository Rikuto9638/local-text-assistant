import type { AssistantActionParameters } from '@shared/contracts/assistant-actions'
import type { AccessibilityNodeSnapshot } from '@shared/contracts/context'
import type { UserProfile } from '@shared/contracts/settings'
import type { AssistantAction } from '@shared/contracts/surface'
import type { AssistantModelContext, LanguagePolicy, NativeModelContext } from '../model'
import { formatBrowserContext } from './browser-preview'

type ModelRequestPreview = {
  context: AssistantModelContext
  profile: UserProfile
  language: LanguagePolicy
  action?: AssistantAction
  parameters?: AssistantActionParameters
  snapshotSource?: 'captured' | 'cache'
}

const actionNames: Record<AssistantAction, string> = {
  polish: 'Polish',
  translate: 'Translate',
  shorten: 'Shorten',
  expand: 'Expand',
  explain: 'Explain',
  summarize: 'Summarize',
  ask: 'Ask',
  draft: 'Draft',
  continue: 'Continue',
}

function indent(value: string): string {
  return value
    .split('\n')
    .map((line) => `    ${line}`)
    .join('\n')
}

function displayText(value: string): string {
  return value ? indent(value) : '    (empty)'
}

function displayOptional(value: string | null): string {
  return value || '(none)'
}

function displayBoolean(value: boolean | null): string {
  if (value === null) {
    return 'Unknown'
  }
  return value ? 'Yes' : 'No'
}

function languageName(languageCode: string): string {
  return new Intl.DisplayNames(['en'], { type: 'language' }).of(languageCode) ?? languageCode
}

function formatLanguagePolicy(policy: LanguagePolicy): string {
  const appLanguageName = languageName(policy.appLanguage)
  if (policy.mode === 'app') {
    return `App language: ${appLanguageName} (${policy.appLanguage})`
  }
  if (policy.mode === 'target') {
    return `Target: ${languageName(policy.targetLanguage)} (${policy.targetLanguage}); app language: ${appLanguageName} (${policy.appLanguage})`
  }
  return `Prefer the source language; use app language ${appLanguageName} (${policy.appLanguage}) as fallback`
}

function formatParameters(parameters: AssistantActionParameters | undefined): string[] {
  if (!parameters || parameters.kind === 'none') {
    return ['• Parameters: None']
  }
  if (parameters.kind === 'translate') {
    return [
      `• Target language: ${languageName(parameters.targetLanguage)} (${parameters.targetLanguage})`,
    ]
  }
  const value = parameters.kind === 'ask' ? parameters.question : parameters.instruction
  return [parameters.kind === 'ask' ? '• Question:' : '• Writing instruction:', displayText(value)]
}

function section(title: string): string[] {
  return ['', title, '─'.repeat(title.length)]
}

function textCapture(
  title: string,
  status: string,
  length: number,
  truncated: boolean,
  text: string,
): string[] {
  return [
    title,
    `  Status: ${status}  •  Length: ${length}  •  Truncated: ${displayBoolean(truncated)}`,
    '  Content:',
    displayText(text),
  ]
}

function formatAccessibilityNode(
  node: AccessibilityNodeSnapshot,
  depth: number,
  lines: string[],
): void {
  const padding = '  '.repeat(depth)
  const type = node.localizedControlType || node.controlType
  const name = node.name || '(unnamed)'
  const flags = [
    node.isFocused ? 'FOCUSED' : null,
    node.isEditable ? 'editable' : null,
    node.isReadOnly === true ? 'read-only' : null,
    node.isOffscreen ? 'offscreen' : null,
    !node.isEnabled ? 'disabled' : null,
    node.isSelected === null ? null : node.isSelected ? 'selected' : 'not selected',
    node.toggleState ? `toggle=${node.toggleState}` : null,
    node.expandCollapseState ? `expand=${node.expandCollapseState}` : null,
  ].filter(Boolean)
  lines.push(`${padding}• ${type}: ${name}${flags.length ? `  [${flags.join(', ')}]` : ''}`)
  const details = [
    node.labelledBy
      ? `labelled by "${node.labelledBy.name}" (${node.labelledBy.localizedControlType || node.labelledBy.controlType})`
      : null,
    node.itemType ? `item type: ${node.itemType}` : null,
    node.itemStatus ? `item status: ${node.itemStatus}` : null,
    node.helpText ? `help: ${node.helpText}` : null,
    node.fullDescription ? `description: ${node.fullDescription}` : null,
    node.ariaRole ? `ARIA role: ${node.ariaRole}` : null,
    node.positionInSet !== null ? `position: ${node.positionInSet}` : null,
    node.sizeOfSet !== null ? `set size: ${node.sizeOfSet}` : null,
    node.level !== null ? `level: ${node.level}` : null,
  ].filter(Boolean)
  if (details.length) {
    lines.push(`${padding}  ${details.join('  •  ')}`)
  }
  if (node.value.status !== 'unavailable') {
    lines.push(
      `${padding}  value (${node.value.status}, length ${node.value.actualLength}${node.value.truncated ? ', truncated' : ''}):`,
      node.value.text
        ? node.value.text
            .split('\n')
            .map((line) => `${padding}    ${line}`)
            .join('\n')
        : `${padding}    (empty)`,
    )
  }
  for (const child of node.children) {
    formatAccessibilityNode(child, depth + 1, lines)
  }
  if (node.childrenTruncated) {
    lines.push(`${padding}  … child controls truncated`)
  }
}

function formatNativeContext(context: NativeModelContext): string[] {
  const lines = [
    ...section('APPLICATION'),
    `• Name: ${displayOptional(context.application.name)}`,
    `• Executable: ${displayOptional(context.application.executableName)}`,
    `• Window title: ${displayOptional(context.application.windowTitle)}`,
    ...section('FOCUSED CONTROL'),
    `• Name: ${displayOptional(context.control.name)}`,
    `• Type: ${context.control.controlType}`,
    `• Localized type: ${displayOptional(context.control.localizedControlType)}`,
    `• Input mode: ${context.control.inputMode}`,
    `• Caret position: ${context.caret.caretPosition}`,
    `• Editable: ${displayBoolean(context.control.isEditable)}`,
    `• Read-only: ${displayBoolean(context.control.isReadOnly)}`,
    `• Labelled by: ${
      context.control.labelledBy
        ? `${context.control.labelledBy.name} — ${
            context.control.labelledBy.localizedControlType ||
            context.control.labelledBy.controlType
          }`
        : '(none)'
    }`,
    `• HelpText: ${displayOptional(context.control.helpText)}`,
    `• ARIA role: ${displayOptional(context.control.ariaRole)}`,
    ...section('TEXT CONTEXT'),
    ...textCapture(
      'Selection',
      context.selection.status,
      context.selection.actualLength,
      context.selection.truncated,
      context.selection.text,
    ),
    '',
    ...textCapture(
      'Complete input',
      context.input.status,
      context.input.actualLength,
      context.input.truncated,
      context.input.text,
    ),
    '',
    'Surrounding text',
    `  Status: ${context.surroundingText.status}`,
    `  Before  •  Length: ${context.surroundingText.beforeActualLength}  •  Truncated: ${displayBoolean(context.surroundingText.beforeTruncated)}`,
    displayText(context.surroundingText.before),
    `  After   •  Length: ${context.surroundingText.afterActualLength}  •  Truncated: ${displayBoolean(context.surroundingText.afterTruncated)}`,
    displayText(context.surroundingText.after),
    '',
    ...textCapture(
      'Current paragraph',
      context.document.paragraphStatus,
      context.document.paragraphActualLength,
      context.document.paragraphTruncated,
      context.document.paragraph,
    ),
    '',
    ...textCapture(
      'Accessible document',
      context.document.status,
      context.document.actualLength,
      context.document.truncated,
      context.document.text,
    ),
    ...section('FOCUSED CONTROL PATH'),
    `Status: ${context.focusPath.status}  •  Order: focused control to window root  •  Count: ${context.focusPath.actualCount}  •  Truncated: ${displayBoolean(context.focusPath.truncated)}`,
  ]

  if (context.focusPath.items.length === 0) {
    lines.push('    (none)')
  } else {
    lines.push(
      ...context.focusPath.items.map(
        (ancestor, index) => `  ${index + 1}. ${ancestor.name} — ${ancestor.controlType}`,
      ),
    )
  }
  lines.push(
    ...section('CURRENT WINDOW ACCESSIBILITY STRUCTURE'),
    `Status: ${context.accessibilityTree.status}  •  Nodes: ${context.accessibilityTree.capturedNodeCount}  •  Source text length: ${context.accessibilityTree.textActualLength}  •  Truncated: ${displayBoolean(context.accessibilityTree.truncated)}`,
  )
  if (context.accessibilityTree.roots.length === 0) {
    lines.push('    (none)')
  } else {
    for (const root of context.accessibilityTree.roots) {
      formatAccessibilityNode(root, 1, lines)
    }
  }
  return lines
}

export function formatModelRequestPreview(request: ModelRequestPreview): string {
  const lines = [
    request.action ? 'ASSISTANT ACTION REQUEST PREVIEW' : 'COMPLETION REQUEST PREVIEW',
    '═'.repeat(request.action ? 32 : 26),
  ]

  if (request.action) {
    lines.push(
      ...section('REQUEST'),
      `• Action: ${actionNames[request.action]} (${request.action})`,
      ...formatParameters(request.parameters),
    )
  } else {
    lines.push(...section('REQUEST'))
  }

  lines.push(
    `• Language: ${formatLanguagePolicy(request.language)}`,
    `• Context: ${
      request.context.kind === 'native-application' ? 'Native application' : 'Browser page'
    }`,
    ...(request.context.kind === 'browser-page' && request.snapshotSource
      ? [`• Page snapshot: ${request.snapshotSource === 'captured' ? 'Captured' : 'Reused'}`]
      : []),
    ...section('USER PROFILE'),
    'Personal context',
    displayText(request.profile.personalContext),
    'Response guidelines',
    displayText(request.profile.responseGuidelines),
    ...(request.context.kind === 'native-application'
      ? formatNativeContext(request.context)
      : formatBrowserContext(request.context)),
  )

  return lines.join('\n')
}
