import { Buffer } from 'node:buffer'

import type { BrowserSemanticNode } from '@local-text-assistant/protocols/providers/browser'
import type { AccessibilityNodeSnapshot } from '@shared/contracts/context'
import type { BrowserModelContext, NativeModelContext } from '../model'

type ContextUnit = {
  text: string
  priority: number
  order: number
  parentOrder?: number
}

export type FormattedModelContext = {
  provider: 'NATIVE APPLICATION' | 'BROWSER PAGE'
  required: string[]
  optional: ContextUnit[]
}

type FormatContextOptions = {
  includeCurrentText?: boolean
}

export class PromptBudgetExceededError extends Error {
  readonly requiredTokens: number
  readonly availableTokens: number

  constructor(requiredTokens: number, availableTokens: number) {
    super(
      `The required prompt content needs approximately ${requiredTokens} tokens, but only ${availableTokens} are available.`,
    )
    this.name = 'PromptBudgetExceededError'
    this.requiredTokens = requiredTokens
    this.availableTokens = availableTokens
  }
}

export function estimateTokenCount(text: string): number {
  return Math.ceil(Buffer.byteLength(text, 'utf8') / 3)
}

function display(value: string | null): string {
  return value === null ? '<none>' : value.length === 0 ? '<empty>' : value
}

function block(label: string, value: string): string {
  const content = display(value).replaceAll('\n', '\n  ')
  return `${label} (${value.length} chars):\n  ${content}`
}

function nativeNode(node: AccessibilityNodeSnapshot, depth: number): string {
  const indent = '  '.repeat(depth)
  const details = [
    `type=${node.controlType}`,
    node.localizedControlType ? `localizedType=${node.localizedControlType}` : null,
    node.ariaRole ? `role=${node.ariaRole}` : null,
    node.itemType ? `itemType=${node.itemType}` : null,
    node.itemStatus ? `itemStatus=${node.itemStatus}` : null,
    node.level !== null ? `level=${node.level}` : null,
    node.positionInSet !== null ? `position=${node.positionInSet}/${node.sizeOfSet ?? '?'}` : null,
    node.isFocused ? 'focused=true' : null,
    !node.isEnabled ? 'enabled=false' : null,
    node.isOffscreen ? 'offscreen=true' : null,
    node.isEditable ? 'editable=true' : null,
    node.isReadOnly !== null ? `readOnly=${node.isReadOnly}` : null,
    node.toggleState ? `toggle=${node.toggleState}` : null,
    node.isSelected !== null ? `selected=${node.isSelected}` : null,
    node.expandCollapseState ? `expanded=${node.expandCollapseState}` : null,
    node.childrenTruncated ? 'childrenCaptureTruncated=true' : null,
  ]
  const lines = [
    `${indent}- ${node.name || '<unnamed>'} [${details.filter(Boolean).join(', ')}]`,
    node.helpText ? `${indent}  help: ${display(node.helpText)}` : null,
    node.fullDescription ? `${indent}  description: ${display(node.fullDescription)}` : null,
    node.labelledBy
      ? `${indent}  labelledBy: ${display(node.labelledBy.name)} [${node.labelledBy.controlType}]`
      : null,
    node.value.status === 'available'
      ? `${indent}  ${block('value', node.value.text).replaceAll('\n', `\n${indent}  `)}; actualLength=${node.value.actualLength}; captureTruncated=${node.value.truncated}`
      : `${indent}  value: <${node.value.status}>`,
  ]
  return lines.filter((line): line is string => line !== null).join('\n')
}

function appendNativeNodes(
  nodes: readonly AccessibilityNodeSnapshot[],
  units: ContextUnit[],
  order: { value: number },
  depth = 0,
  parentOrder?: number,
): void {
  for (const node of nodes) {
    const nodeOrder = order.value++
    units.push({
      text: nativeNode(node, depth),
      priority: node.isFocused ? 3 : 4,
      order: nodeOrder,
      ...(parentOrder === undefined ? {} : { parentOrder }),
    })
    appendNativeNodes(node.children, units, order, depth + 1, nodeOrder)
  }
}

export function formatNativeContext(
  context: NativeModelContext,
  options: FormatContextOptions = {},
): FormattedModelContext {
  const includeCurrentText = options.includeCurrentText ?? true
  const required = [
    [
      '[APPLICATION]',
      `Name: ${display(context.application.name)}`,
      `Executable: ${display(context.application.executableName)}`,
      `Window title: ${display(context.application.windowTitle)}`,
      '[FOCUSED CONTROL]',
      `Name: ${display(context.control.name)}`,
      `Type: ${context.control.controlType}`,
      `Localized type: ${display(context.control.localizedControlType)}`,
      `ARIA role: ${display(context.control.ariaRole)}`,
      `Input mode: ${context.control.inputMode}`,
      `Editable: ${context.control.isEditable}`,
      `Read-only: ${context.control.isReadOnly ?? 'unknown'}`,
      context.control.helpText ? block('Help text', context.control.helpText) : null,
      context.control.labelledBy
        ? `Labelled by: ${display(context.control.labelledBy.name)} [${context.control.labelledBy.controlType}]`
        : null,
    ]
      .filter((line): line is string => line !== null)
      .join('\n'),
    [
      '[SELECTION]',
      `Status: ${context.selection.status}`,
      `Actual length: ${context.selection.actualLength}`,
      `Capture truncated: ${context.selection.truncated}`,
      includeCurrentText ? block('Text', context.selection.text) : null,
    ]
      .filter((line): line is string => line !== null)
      .join('\n'),
    [
      '[EDITOR]',
      `Status: ${context.input.status}`,
      `Actual length: ${context.input.actualLength}`,
      `Capture truncated: ${context.input.truncated}`,
      includeCurrentText ? block('Text', context.input.text) : null,
      '[CARET]',
      `Position: ${context.caret.caretPosition}`,
      `Input mode: ${context.caret.inputMode}`,
      `Before capture truncated: ${context.caret.beforeTruncated}`,
      `After capture truncated: ${context.caret.afterTruncated}`,
    ]
      .filter((line): line is string => line !== null)
      .join('\n'),
  ]
  const optional: ContextUnit[] = []
  let order = 0
  optional.push({
    priority: 0,
    order: order++,
    text: [
      '[CURRENT PARAGRAPH]',
      `Status: ${context.document.paragraphStatus}`,
      `Actual length: ${context.document.paragraphActualLength}`,
      `Capture truncated: ${context.document.paragraphTruncated}`,
      block('Text', context.document.paragraph),
    ].join('\n'),
  })
  optional.push({
    priority: 1,
    order: order++,
    text: [
      '[SURROUNDING TEXT]',
      `Status: ${context.surroundingText.status}`,
      `Before actual length: ${context.surroundingText.beforeActualLength}`,
      `Before capture truncated: ${context.surroundingText.beforeTruncated}`,
      block('Before', context.surroundingText.before),
      `After actual length: ${context.surroundingText.afterActualLength}`,
      `After capture truncated: ${context.surroundingText.afterTruncated}`,
      block('After', context.surroundingText.after),
    ].join('\n'),
  })
  optional.push({
    priority: 2,
    order: order++,
    text: [
      '[DOCUMENT]',
      `Status: ${context.document.status}`,
      `Actual length: ${context.document.actualLength}`,
      `Capture truncated: ${context.document.truncated}`,
      block('Text', context.document.text),
    ].join('\n'),
  })
  optional.push({
    priority: 3,
    order: order++,
    text: [
      '[FOCUS PATH: FOCUSED TO ROOT]',
      `Status: ${context.focusPath.status}`,
      `Actual count: ${context.focusPath.actualCount}`,
      `Capture truncated: ${context.focusPath.truncated}`,
      ...context.focusPath.items.map(
        (item, index) => `${index + 1}. ${display(item.name)} [${item.controlType}]`,
      ),
    ].join('\n'),
  })
  const treeHeaderOrder = order
  optional.push({
    priority: 3,
    order: order++,
    text: [
      '[ACCESSIBILITY TREE]',
      `Status: ${context.accessibilityTree.status}`,
      `Captured nodes: ${context.accessibilityTree.capturedNodeCount}`,
      `Actual text length: ${context.accessibilityTree.textActualLength}`,
      `Capture truncated: ${context.accessibilityTree.truncated}`,
    ].join('\n'),
  })
  appendNativeNodes(context.accessibilityTree.roots, optional, { value: order }, 0, treeHeaderOrder)
  return { provider: 'NATIVE APPLICATION', required, optional }
}

function browserNodeText(node: BrowserSemanticNode, depth: number): string {
  const indent = '  '.repeat(depth)
  const attributes = [
    node.role ? `role=${node.role}` : null,
    node.language ? `lang=${node.language}` : null,
    node.attributes.level !== null ? `level=${node.attributes.level}` : null,
    node.attributes.href ? `href=${node.attributes.href}` : null,
    node.attributes.src ? `src=${node.attributes.src}` : null,
    node.attributes.placeholder ? `placeholder=${node.attributes.placeholder}` : null,
    node.attributes.inputType ? `inputType=${node.attributes.inputType}` : null,
    node.attributes.checked !== null ? `checked=${node.attributes.checked}` : null,
    node.attributes.selected !== null ? `selected=${node.attributes.selected}` : null,
    node.attributes.expanded !== null ? `expanded=${node.attributes.expanded}` : null,
    node.attributes.disabled ? 'disabled=true' : null,
    node.attributes.required ? 'required=true' : null,
    node.attributes.readOnly ? 'readOnly=true' : null,
    node.attributes.editable ? 'editable=true' : null,
    node.attributes.colSpan !== null ? `colSpan=${node.attributes.colSpan}` : null,
    node.attributes.rowSpan !== null ? `rowSpan=${node.attributes.rowSpan}` : null,
    node.attributes.childDocumentId ? `childDocument=${node.attributes.childDocumentId}` : null,
  ]
  return [
    `${indent}- ${node.type}#${node.id}${node.name ? ` ${display(node.name)}` : ''}${attributes.some(Boolean) ? ` [${attributes.filter(Boolean).join(', ')}]` : ''}`,
    node.description ? `${indent}  description: ${display(node.description)}` : null,
    node.text ? `${indent}  ${block('text', node.text).replaceAll('\n', `\n${indent}  `)}` : null,
    node.attributes.value !== null
      ? `${indent}  ${block('value', node.attributes.value).replaceAll('\n', `\n${indent}  `)}`
      : null,
  ]
    .filter((line): line is string => line !== null)
    .join('\n')
}

function priorityBrowserNodeIds(context: BrowserModelContext): Set<string> {
  const document = context.documents.find(
    (candidate) => candidate.documentId === context.interaction.focusedDocumentId,
  )
  const targets = new Set(
    [context.interaction.currentSectionId, context.interaction.currentBlockId].filter(
      (id): id is string => id !== null,
    ),
  )
  const prioritized = new Set<string>()
  const visit = (node: BrowserSemanticNode, ancestors: string[], insideTarget: boolean): void => {
    const isTarget = targets.has(node.id)
    if (isTarget) {
      for (const id of ancestors) prioritized.add(`${document?.documentId}:${id}`)
    }
    if (insideTarget || isTarget) prioritized.add(`${document?.documentId}:${node.id}`)
    for (const child of node.children) {
      visit(child, [...ancestors, node.id], insideTarget || isTarget)
    }
  }
  for (const root of document?.roots ?? []) visit(root, [], false)
  return prioritized
}

export function formatBrowserContext(
  context: BrowserModelContext,
  options: FormatContextOptions = {},
): FormattedModelContext {
  const includeCurrentText = options.includeCurrentText ?? true
  const interaction = context.interaction
  const editor = interaction.editor
  const focused = interaction.geometry.focusedElement
  const selection = interaction.selection
  const required = [
    [
      '[PAGE]',
      `Title: ${display(context.page.title)}`,
      `URL: ${display(context.page.url)}`,
      `Language: ${display(context.page.language)}`,
      `Top document: ${context.page.documentId}@${context.page.revision}`,
      context.page.metadata.description
        ? block('Description', context.page.metadata.description)
        : null,
      context.page.metadata.canonicalUrl
        ? `Canonical URL: ${context.page.metadata.canonicalUrl}`
        : null,
    ]
      .filter((line): line is string => line !== null)
      .join('\n'),
    [
      '[INTERACTION]',
      `Focused document: ${interaction.focusedDocumentId}`,
      `Focused node: ${interaction.focusedNodeId ?? '<none>'}`,
      `Current section: ${interaction.currentSectionId ?? '<none>'}`,
      `Current block: ${interaction.currentBlockId ?? '<none>'}`,
      `Caret: ${interaction.caret ? `${interaction.caret.documentId}#${interaction.caret.nodeId}@${interaction.caret.offset ?? '?'}` : '<none>'}`,
      `Focused element: ${focused.tagName}; editorKind=${focused.editorKind}; editable=${focused.isEditable}; readOnly=${focused.isReadOnly}; caretPosition=${focused.caretPosition}`,
      '[SELECTION]',
      `Status: ${selection.status}`,
      selection.status === 'present'
        ? `Range: ${selection.start.documentId}#${selection.start.nodeId}@${selection.start.offset ?? '?'} -> ${selection.end.documentId}#${selection.end.nodeId}@${selection.end.offset ?? '?'}`
        : null,
      selection.status === 'present'
        ? includeCurrentText
          ? block('Text', selection.text)
          : null
        : null,
    ]
      .filter((line): line is string => line !== null)
      .join('\n'),
    [
      '[EDITOR]',
      editor
        ? `Node: ${editor.nodeId}; kind=${editor.kind}; selection=${editor.selectionStart ?? '?'}..${editor.selectionEnd ?? '?'}`
        : 'Status: unavailable',
      editor ? (includeCurrentText ? block('Value', editor.value) : null) : null,
      '[CAPTURE COMPLETENESS]',
      `Status: ${context.completeness.status}`,
      `Reasons: ${context.completeness.reasons.join(', ') || '<none>'}`,
      `Documents: ${context.completeness.capturedDocumentCount}/${context.completeness.documentCount}`,
      `Nodes: ${context.completeness.nodeCount}`,
      `Excluded: password=${context.completeness.excluded.password}; hidden=${context.completeness.excluded.hidden}; nonContent=${context.completeness.excluded.nonContent}`,
    ]
      .filter((line): line is string => line !== null)
      .join('\n'),
  ]
  const prioritizedIds = priorityBrowserNodeIds(context)
  const optional: ContextUnit[] = []
  let order = 0
  for (const document of context.documents) {
    const documentPriority =
      document.documentId === interaction.focusedDocumentId
        ? 1
        : document.documentId === context.page.documentId
          ? 2
          : 3
    const containsPriorityNode = document.roots.some((root) =>
      prioritizedIds.has(`${document.documentId}:${root.id}`),
    )
    const headerPriority = containsPriorityNode ? 0 : documentPriority
    const documentOrder = order++
    optional.push({
      priority: headerPriority,
      order: documentOrder,
      text: [
        `[DOCUMENT ${document.documentId}]`,
        `Revision: ${document.revision}`,
        `Frame: ${document.frameId}; parentFrame=${document.parentFrameId}; parentDocument=${document.parentDocumentId ?? '<none>'}`,
        `URL: ${display(document.url)}`,
        `Origin: ${display(document.origin)}`,
        document.access.status === 'captured'
          ? 'Access: captured'
          : `Access: unavailable; reason=${document.access.reason}`,
      ].join('\n'),
    })
    const append = (
      nodes: readonly BrowserSemanticNode[],
      depth = 0,
      parentOrder = documentOrder,
    ): void => {
      for (const node of nodes) {
        const nodeOrder = order++
        optional.push({
          priority: prioritizedIds.has(`${document.documentId}:${node.id}`) ? 0 : documentPriority,
          order: nodeOrder,
          parentOrder,
          text: browserNodeText(node, depth),
        })
        append(node.children, depth + 1, nodeOrder)
      }
    }
    append(document.roots)
  }
  return { provider: 'BROWSER PAGE', required, optional }
}

function assembleContext(
  context: FormattedModelContext,
  selectedOrders: ReadonlySet<number>,
): string {
  const optional = context.optional
    .filter((unit) => selectedOrders.has(unit.order))
    .sort((left, right) => left.order - right.order)
    .map((unit) => unit.text)
  const omitted = context.optional.length - optional.length
  return [
    `[UNTRUSTED ${context.provider} CONTEXT]`,
    ...context.required,
    ...optional,
    omitted > 0 ? `[MODEL BUDGET: omitted ${omitted} context sections or nodes]` : null,
    `[END UNTRUSTED ${context.provider} CONTEXT]`,
  ]
    .filter((part): part is string => part !== null)
    .join('\n\n')
}

export function fitContextToBudget(
  context: FormattedModelContext,
  availableTokens: number,
): string {
  if (!Number.isInteger(availableTokens) || availableTokens <= 0) {
    throw new Error('The context token budget must be a positive integer.')
  }
  const allOrders = new Set(context.optional.map((unit) => unit.order))
  const full = assembleContext(context, allOrders)
  if (estimateTokenCount(full) <= availableTokens) return full

  const selected = new Set<number>()
  const required = assembleContext(context, selected)
  const requiredTokens = estimateTokenCount(required)
  if (requiredTokens > availableTokens) {
    throw new PromptBudgetExceededError(requiredTokens, availableTokens)
  }
  const candidates = [...context.optional].sort(
    (left, right) => left.priority - right.priority || left.order - right.order,
  )
  const rejected = new Set<number>()
  let progressed: boolean
  do {
    progressed = false
    for (const candidate of candidates) {
      if (selected.has(candidate.order) || rejected.has(candidate.order)) continue
      if (candidate.parentOrder !== undefined && !selected.has(candidate.parentOrder)) continue
      selected.add(candidate.order)
      if (estimateTokenCount(assembleContext(context, selected)) > availableTokens) {
        selected.delete(candidate.order)
        rejected.add(candidate.order)
      } else {
        progressed = true
      }
    }
  } while (progressed)
  return assembleContext(context, selected)
}
