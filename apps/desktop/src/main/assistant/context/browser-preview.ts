import type {
  BrowserPageInteraction,
  BrowserSemanticNode,
} from '@local-text-assistant/protocols/providers/browser'
import type { BrowserModelContext } from '../model'

type References = Map<string, Map<string, string[]>>

function display(value: string | null): string {
  return value || '(none)'
}

function reference(documentId: string, nodeId: string, offset: number | null): string {
  return `${documentId}/${nodeId}${offset === null ? '' : `@${offset}`}`
}

function rect(value: { x: number; y: number; width: number; height: number } | null): string {
  return value ? `${value.x}, ${value.y}, ${value.width} × ${value.height}` : '(none)'
}

function addReference(
  references: References,
  documentId: string,
  nodeId: string | null,
  label: string,
): void {
  if (!nodeId) {
    return
  }
  const document = references.get(documentId) ?? new Map<string, string[]>()
  references.set(documentId, document)
  const labels = document.get(nodeId) ?? []
  labels.push(label)
  document.set(nodeId, labels)
}

function interactionReferences(interaction: BrowserPageInteraction): References {
  const references: References = new Map()
  addReference(references, interaction.focusedDocumentId, interaction.focusedNodeId, 'focused')
  addReference(
    references,
    interaction.focusedDocumentId,
    interaction.editor?.nodeId ?? null,
    'editor',
  )
  addReference(
    references,
    interaction.focusedDocumentId,
    interaction.currentBlockId,
    'current block',
  )
  addReference(
    references,
    interaction.focusedDocumentId,
    interaction.currentSectionId,
    'current section',
  )
  if (interaction.caret) {
    addReference(references, interaction.caret.documentId, interaction.caret.nodeId, 'caret')
  }
  if (interaction.selection.status === 'present') {
    addReference(
      references,
      interaction.selection.start.documentId,
      interaction.selection.start.nodeId,
      'selection start',
    )
    addReference(
      references,
      interaction.selection.end.documentId,
      interaction.selection.end.nodeId,
      'selection end',
    )
  }
  return references
}

function nodeLines(
  node: BrowserSemanticNode,
  documentId: string,
  references: References,
  depth: number,
): string[] {
  const padding = '  '.repeat(depth)
  const markers = references.get(documentId)?.get(node.id) ?? []
  const lines = [
    `${padding}• ${node.type} [id=${node.id}${markers.length ? `; ${markers.join('; ')}` : ''}]`,
  ]
  const values = [
    ['Role', node.role],
    ['Name', node.name],
    ['Description', node.description],
    ['Text', node.text],
    ['Language', node.language],
  ] as const
  for (const [label, value] of values) {
    if (value) {
      lines.push(`${padding}  ${label}: ${value}`)
    }
  }
  const attributes = [
    node.attributes.level === null ? null : `level=${node.attributes.level}`,
    node.attributes.href ? `href=${node.attributes.href}` : null,
    node.attributes.src ? `src=${node.attributes.src}` : null,
    node.attributes.placeholder ? `placeholder=${node.attributes.placeholder}` : null,
    node.attributes.inputType ? `inputType=${node.attributes.inputType}` : null,
    node.attributes.value === null ? null : `value=${node.attributes.value}`,
    node.attributes.checked === null ? null : `checked=${node.attributes.checked}`,
    node.attributes.selected === null ? null : `selected=${node.attributes.selected}`,
    node.attributes.expanded === null ? null : `expanded=${node.attributes.expanded}`,
    `disabled=${node.attributes.disabled}`,
    `required=${node.attributes.required}`,
    `readOnly=${node.attributes.readOnly}`,
    `editable=${node.attributes.editable}`,
    node.attributes.colSpan === null ? null : `colSpan=${node.attributes.colSpan}`,
    node.attributes.rowSpan === null ? null : `rowSpan=${node.attributes.rowSpan}`,
    node.attributes.childDocumentId ? `childDocument=${node.attributes.childDocumentId}` : null,
  ].filter((value): value is string => value !== null)
  lines.push(`${padding}  Attributes: ${attributes.join('; ')}`)
  for (const child of node.children) {
    lines.push(...nodeLines(child, documentId, references, depth + 1))
  }
  return lines
}

export function formatBrowserContext(context: BrowserModelContext): string[] {
  const interaction = context.interaction
  const selection =
    interaction.selection.status === 'present'
      ? [
          `• Selection: ${interaction.selection.text}`,
          `• Selection start: ${reference(
            interaction.selection.start.documentId,
            interaction.selection.start.nodeId,
            interaction.selection.start.offset,
          )}`,
          `• Selection end: ${reference(
            interaction.selection.end.documentId,
            interaction.selection.end.nodeId,
            interaction.selection.end.offset,
          )}`,
        ]
      : [`• Selection: ${interaction.selection.status}`]
  const editor = interaction.editor
    ? [
        `• Editor: ${interaction.focusedDocumentId}/${interaction.editor.nodeId}`,
        `• Editor kind: ${interaction.editor.kind}`,
        `• Editor value: ${interaction.editor.value}`,
        `• Editor selection: ${interaction.editor.selectionStart ?? '(unknown)'}–${
          interaction.editor.selectionEnd ?? '(unknown)'
        }`,
      ]
    : ['• Editor: (none)']
  const focused = interaction.geometry.focusedElement
  const references = interactionReferences(interaction)
  const lines = [
    '',
    'BROWSER INTERACTION',
    '───────────────────',
    `• Focused document: ${interaction.focusedDocumentId}`,
    `• Focused node: ${display(interaction.focusedNodeId)}`,
    ...selection,
    ...editor,
    `• Caret: ${
      interaction.caret
        ? reference(
            interaction.caret.documentId,
            interaction.caret.nodeId,
            interaction.caret.offset,
          )
        : '(none)'
    }`,
    `• Current block: ${display(interaction.currentBlockId)}`,
    `• Current section: ${display(interaction.currentSectionId)}`,
    `• Anchor rect: ${rect(interaction.anchorRect)}`,
    `• Selection geometry: ${interaction.geometry.selection.status}; meaningful text=${interaction.geometry.selection.hasMeaningfulText}`,
    ...interaction.geometry.selection.rectangles.map(
      (rectangle, index) => `  ${index + 1}. ${rect(rectangle)}`,
    ),
    `• Focused element: ${focused.tagName}; kind=${focused.editorKind}; editable=${focused.isEditable}; readOnly=${focused.isReadOnly}; password=${focused.isPassword}; content=${focused.contentStatus}; caret=${focused.caretPosition}`,
    `• Focused element bounds: ${rect(focused.bounds)}`,
    `• Caret rect: ${rect(focused.caretRect)}`,
    '',
    'PAGE',
    '────',
    `• Schema: ${context.schema} v${context.schemaVersion}`,
    `• Title: ${context.page.title || '(untitled)'}`,
    `• URL: ${context.page.url}`,
    `• Language: ${context.page.language || '(none)'}`,
    `• Document: ${context.page.documentId}`,
    `• Revision: ${context.page.revision}`,
    `• Description: ${display(context.page.metadata.description)}`,
    `• Canonical URL: ${display(context.page.metadata.canonicalUrl)}`,
    `• Viewport: ${context.page.viewport.width} × ${context.page.viewport.height}; DPR=${context.page.viewport.devicePixelRatio}; visual offset=${context.page.viewport.visualViewport.offsetLeft}, ${context.page.viewport.visualViewport.offsetTop}; visual size=${context.page.viewport.visualViewport.width} × ${context.page.viewport.visualViewport.height}; scale=${context.page.viewport.visualViewport.scale}`,
    '',
    'CAPTURE COMPLETENESS',
    '────────────────────',
    `• Status: ${context.completeness.status}`,
    `• Reasons: ${context.completeness.reasons.join(', ') || '(none)'}`,
    `• Documents: ${context.completeness.capturedDocumentCount}/${context.completeness.documentCount}`,
    `• Nodes: ${context.completeness.nodeCount}`,
    `• Excluded: password=${context.completeness.excluded.password}; hidden=${context.completeness.excluded.hidden}; non-content=${context.completeness.excluded.nonContent}`,
    '',
    'DOCUMENTS',
    '─────────',
  ]
  for (const document of context.documents) {
    lines.push(
      '',
      `Document ${document.documentId}`,
      `  Frame: ${document.frameId}; parent frame=${document.parentFrameId}; parent document=${document.parentDocumentId ?? '(none)'}`,
      `  Revision: ${document.revision}`,
      `  URL: ${document.url}`,
      `  Origin: ${document.origin}`,
      `  Access: ${
        document.access.status === 'captured'
          ? 'captured'
          : `unavailable (${document.access.reason})`
      }`,
      `  Viewport: ${
        document.viewport
          ? `${document.viewport.width} × ${document.viewport.height}; DPR=${document.viewport.devicePixelRatio}; visual offset=${document.viewport.visualViewport.offsetLeft}, ${document.viewport.visualViewport.offsetTop}; visual size=${document.viewport.visualViewport.width} × ${document.viewport.visualViewport.height}; scale=${document.viewport.visualViewport.scale}`
          : '(unavailable)'
      }`,
    )
    if (document.access.status === 'captured') {
      if (document.roots.length === 0) {
        lines.push('  Semantic tree: (empty)')
      } else {
        lines.push(
          '  Semantic tree:',
          ...document.roots.flatMap((node) => nodeLines(node, document.documentId, references, 2)),
        )
      }
    }
  }
  return lines
}
