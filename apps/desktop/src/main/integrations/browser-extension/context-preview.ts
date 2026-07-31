import type {
  BrowserPageContext,
  BrowserSemanticNode,
} from '@local-text-assistant/protocols/providers/browser'

function nodeLines(node: BrowserSemanticNode, depth: number): string[] {
  const detail = [node.name, node.text].filter(Boolean).join(' — ')
  return [
    `${'  '.repeat(depth)}- ${node.type}${detail ? `: ${detail}` : ''}`,
    ...node.children.flatMap((child) => nodeLines(child, depth + 1)),
  ]
}

export function formatContextPreview(context: BrowserPageContext): string {
  const lines = [
    `${context.page.title || '(untitled)'}`,
    context.page.url,
    `Revision: ${context.page.revision}`,
    `Completeness: ${context.completeness.status}${
      context.completeness.reasons.length ? ` (${context.completeness.reasons.join(', ')})` : ''
    }`,
    `Interaction: ${context.interaction.focusedDocumentId} / ${
      context.interaction.focusedNodeId ?? 'none'
    }`,
  ]
  for (const document of context.documents) {
    lines.push(
      '',
      `Document ${document.documentId} [frame ${document.frameId}] ${document.url}`,
      `Access: ${document.access.status}`,
    )
    if (document.access.status === 'captured') {
      lines.push(...document.roots.flatMap((node) => nodeLines(node, 0)))
    }
  }
  return lines.join('\n')
}
