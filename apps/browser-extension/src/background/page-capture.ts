import {
  browserCaptureChunkResultSchema,
  browserCaptureManifestSchema,
  browserDocumentCapturePayloadSchema,
  browserPageContextSchema,
  browserPageContextSchemaName,
  browserPageContextSchemaVersion,
  browserCaptureMessageType,
  browserCaptureChunkMessageType,
  type BrowserDocumentCapturePayload,
  type BrowserPageCaptureParams,
  type BrowserPageContext,
  type BrowserSemanticNode,
} from '@local-text-assistant/protocols/providers/browser'

type Frame = {
  frameId: number
  parentFrameId: number
  documentId: string
  parentDocumentId?: string
  documentLifecycle: string
  url: string
}

function getAllFrames(tabId: number): Promise<Frame[] | null> {
  return new Promise((resolve) => browser.webNavigation.getAllFrames({ tabId }, resolve))
}

function decode(data: string): Uint8Array {
  const binary = atob(data)
  return Uint8Array.from(binary, (character) => character.charCodeAt(0))
}

async function hash(bytes: Uint8Array): Promise<string> {
  const source = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', source))]
    .map((value) => value.toString(16).padStart(2, '0'))
    .join('')
}

async function captureFrame(
  tabId: number,
  frame: Frame,
  params: BrowserPageCaptureParams,
  includeInteraction: boolean,
  maxNodes: number | null,
): Promise<BrowserDocumentCapturePayload> {
  const input = await browser.tabs.sendMessage(
    tabId,
    {
      type: browserCaptureMessageType,
      activationId: params.activationId,
      documentId: frame.documentId,
      frameId: frame.frameId,
      parentFrameId: frame.parentFrameId,
      parentDocumentId: frame.parentDocumentId ?? null,
      expectedRevision: includeInteraction ? params.target.revision : null,
      includeInteraction,
      maxNodes,
    },
    { frameId: frame.frameId, documentId: frame.documentId },
  )
  const manifest = browserCaptureManifestSchema.parse(input)
  const chunks = Array.from({ length: manifest.chunkCount }) as Uint8Array[]
  let nextIndex = 0
  const pull = async (): Promise<void> => {
    while (nextIndex < manifest.chunkCount) {
      const index = nextIndex++
      const result = browserCaptureChunkResultSchema.parse(
        await browser.tabs.sendMessage(
          tabId,
          { type: browserCaptureChunkMessageType, transferId: manifest.transferId, index },
          { frameId: frame.frameId, documentId: frame.documentId },
        ),
      )
      const bytes = decode(result.data)
      if (
        result.transferId !== manifest.transferId ||
        result.index !== index ||
        result.chunkCount !== manifest.chunkCount ||
        result.byteLength !== bytes.length ||
        result.sha256 !== (await hash(bytes))
      ) {
        throw new Error('A browser document capture chunk failed integrity validation.')
      }
      chunks[index] = bytes
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, manifest.chunkCount) }, () => pull()))
  const bytes = new Uint8Array(chunks.reduce((sum, chunk) => sum + chunk.length, 0))
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.length
  }
  if (bytes.length !== manifest.byteLength || (await hash(bytes)) !== manifest.sha256) {
    throw new Error('The browser document capture failed integrity validation.')
  }
  return browserDocumentCapturePayloadSchema.parse(JSON.parse(new TextDecoder().decode(bytes)))
}

function nodeCount(nodes: readonly BrowserSemanticNode[]): number {
  return nodes.reduce((count, node) => count + 1 + nodeCount(node.children), 0)
}

function pruneNodes(
  nodes: BrowserSemanticNode[],
  protectedIds: ReadonlySet<string>,
  amount: number,
): number {
  let removed = 0
  for (let index = nodes.length - 1; index >= 0 && removed < amount; index -= 1) {
    const node = nodes[index]!
    removed += pruneNodes(node.children, protectedIds, amount - removed)
    if (removed < amount && node.children.length === 0 && !protectedIds.has(node.id)) {
      nodes.splice(index, 1)
      removed += 1
    }
  }
  return removed
}

function frameNodes(nodes: readonly BrowserSemanticNode[]): BrowserSemanticNode[] {
  return nodes.flatMap((node) => [
    ...(node.type === 'frame' ? [node] : []),
    ...frameNodes(node.children),
  ])
}

export async function captureContext(
  params: BrowserPageCaptureParams,
  sessionId: string,
): Promise<BrowserPageContext> {
  const before = (await getAllFrames(params.target.tabId))?.filter(
    (frame) => frame.documentLifecycle === 'active',
  )
  if (!before) throw new Error('The browser frame tree is unavailable.')
  const top = before.find((frame) => frame.frameId === 0)
  const target = before.find(
    (frame) =>
      frame.frameId === params.target.frameId && frame.documentId === params.target.documentId,
  )
  if (!top || !target) throw new Error('The browser capture target changed.')

  const ordered = [
    target,
    ...before
      .filter((frame) => frame !== target)
      .sort((a, b) => (a === top ? -1 : b === top ? 1 : a.frameId - b.frameId)),
  ]
  const payloads: BrowserDocumentCapturePayload[] = []
  const unavailable: BrowserPageContext['documents'] = []
  let remaining = params.limits.maxNodes
  for (const frame of ordered) {
    try {
      const payload = await captureFrame(
        params.target.tabId,
        frame,
        params,
        frame === target,
        remaining,
      )
      payloads.push(payload)
      if (remaining !== null) remaining = Math.max(0, remaining - nodeCount(payload.document.roots))
    } catch (error) {
      if (frame === top || frame === target) throw error
      const reason = /^(?:about|chrome|chrome-extension|edge|moz-extension):/.test(frame.url)
        ? ('restricted' as const)
        : error instanceof Error &&
            /receiving end|could not establish connection/i.test(error.message)
          ? ('missing-content-script' as const)
          : ('capture-failed' as const)
      unavailable.push({
        documentId: frame.documentId,
        revision: `${frame.documentId}:0`,
        frameId: frame.frameId,
        parentFrameId: frame.parentFrameId,
        parentDocumentId: frame.parentDocumentId ?? null,
        url: frame.url,
        origin: '',
        access: { status: 'unavailable', reason },
        viewport: null,
        roots: [],
      })
    }
  }
  const after = (await getAllFrames(params.target.tabId))?.filter(
    (frame) => frame.documentLifecycle === 'active',
  )
  if (
    !after ||
    before.length !== after.length ||
    before.some(
      (frame) =>
        !after.some(
          (current) => current.frameId === frame.frameId && current.documentId === frame.documentId,
        ),
    )
  ) {
    throw new Error('The browser frame tree changed during capture.')
  }
  const topPayload = payloads.find((payload) => payload.document.frameId === 0)!
  const interaction = payloads.find((payload) => payload.interaction)?.interaction
  if (!interaction) throw new Error('The browser interaction context is unavailable.')
  const reasons = new Set<BrowserPageContext['completeness']['reasons'][number]>()
  if (unavailable.length) reasons.add('frame-unavailable')
  if (payloads.some((payload) => payload.nodeLimitReached)) reasons.add('node-limit')
  const excluded = payloads.reduce(
    (sum, payload) => ({
      password: sum.password + payload.excluded.password,
      hidden: sum.hidden + payload.excluded.hidden,
      nonContent: sum.nonContent + payload.excluded.nonContent,
    }),
    { password: 0, hidden: 0, nonContent: 0 },
  )
  const context: BrowserPageContext = {
    schema: browserPageContextSchemaName,
    schemaVersion: browserPageContextSchemaVersion,
    page: {
      title: topPayload.pageMetadata.title,
      url: topPayload.document.url,
      language: topPayload.pageMetadata.language,
      documentId: topPayload.document.documentId,
      revision: topPayload.document.revision,
      viewport: topPayload.document.viewport!,
      metadata: {
        description: topPayload.pageMetadata.description,
        canonicalUrl: topPayload.pageMetadata.canonicalUrl,
      },
    },
    documents: [
      ...payloads
        .map((payload) => payload.document)
        .sort((a, b) => (a.frameId === 0 ? -1 : b.frameId === 0 ? 1 : a.frameId - b.frameId)),
      ...unavailable,
    ],
    interaction,
    completeness: {
      status: reasons.size ? 'partial' : 'complete',
      reasons: [...reasons],
      documentCount: before.length,
      capturedDocumentCount: payloads.length,
      nodeCount: payloads.reduce((sum, payload) => sum + nodeCount(payload.document.roots), 0),
      excluded,
    },
  }
  for (const document of context.documents) {
    if (!document.parentDocumentId) continue
    const parent = context.documents.find(
      (candidate) =>
        candidate.documentId === document.parentDocumentId &&
        candidate.access.status === 'captured',
    )
    if (!parent) continue
    const candidates = frameNodes(parent.roots).filter(
      (node) => node.attributes.childDocumentId === null,
    )
    const frame = candidates.find((node) => node.attributes.src === document.url) ?? candidates[0]
    if (frame) frame.attributes.childDocumentId = document.documentId
  }
  const maxBytes = params.limits.maxBytes
  if (maxBytes !== null) {
    const protectedIds = new Set(
      [
        interaction.focusedNodeId,
        interaction.currentBlockId,
        interaction.currentSectionId,
        interaction.editor?.nodeId,
        interaction.caret?.nodeId,
        interaction.selection.status === 'present' ? interaction.selection.start.nodeId : null,
        interaction.selection.status === 'present' ? interaction.selection.end.nodeId : null,
      ].filter((id): id is string => id !== null && id !== undefined),
    )
    let byteLength = new TextEncoder().encode(JSON.stringify(context)).length
    while (byteLength > maxBytes) {
      const total = context.documents.reduce((sum, document) => sum + nodeCount(document.roots), 0)
      const amount = Math.max(1, Math.ceil(total * (1 - maxBytes / byteLength)))
      let removed = 0
      const noProtectedIds = new Set<string>()
      for (let index = context.documents.length - 1; index >= 0 && removed < amount; index -= 1) {
        const document = context.documents[index]!
        removed += pruneNodes(
          document.roots,
          document.documentId === interaction.focusedDocumentId ? protectedIds : noProtectedIds,
          amount - removed,
        )
      }
      if (removed === 0) {
        throw new Error(
          'The required browser interaction context exceeds the configured byte limit.',
        )
      }
      context.completeness.nodeCount -= removed
      context.completeness.status = 'partial'
      if (!context.completeness.reasons.includes('byte-limit')) {
        context.completeness.reasons.push('byte-limit')
      }
      byteLength = new TextEncoder().encode(JSON.stringify(context)).length
    }
  }
  void sessionId
  return browserPageContextSchema.parse(context)
}
