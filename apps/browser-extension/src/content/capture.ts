import {
  browserCaptureChunkPayloadBytes,
  browserCaptureTransferTtlMs,
  browserDocumentCapturePayloadSchema,
  type BrowserCaptureChunkResult,
  type BrowserCaptureManifest,
  type BrowserDocumentCapturePayload,
  type BrowserDocument,
  type BrowserPageInteraction,
  type BrowserSemanticNode,
} from '@local-text-assistant/protocols/providers/browser'
import { inspectInteraction } from './interaction'
import { documentRevision } from './revision'

type CaptureRequest = {
  activationId: string
  documentId: string
  frameId: number
  parentFrameId: number
  parentDocumentId: string | null
  expectedRevision: string | null
  includeInteraction: boolean
  maxNodes: number | null
}

type Transfer = { chunks: Uint8Array[]; hashes: string[]; expiresAt: number; served: Set<number> }
const transfers = new Map<string, Transfer>()

const nodeTags: Record<string, BrowserSemanticNode['type']> = {
  article: 'region',
  aside: 'region',
  main: 'region',
  nav: 'region',
  header: 'region',
  footer: 'region',
  section: 'section',
  h1: 'heading',
  h2: 'heading',
  h3: 'heading',
  h4: 'heading',
  h5: 'heading',
  h6: 'heading',
  p: 'paragraph',
  ul: 'list',
  ol: 'list',
  li: 'list-item',
  table: 'table',
  tr: 'row',
  td: 'cell',
  th: 'cell',
  pre: 'code',
  code: 'code',
  blockquote: 'quote',
  q: 'quote',
  a: 'link',
  img: 'image',
  form: 'form',
  input: 'control',
  textarea: 'control',
  select: 'control',
  button: 'control',
  dialog: 'dialog',
  iframe: 'frame',
  frame: 'frame',
}

const roleTypes: Partial<Record<string, BrowserSemanticNode['type']>> = {
  region: 'region',
  banner: 'region',
  navigation: 'region',
  main: 'region',
  complementary: 'region',
  contentinfo: 'region',
  section: 'section',
  heading: 'heading',
  list: 'list',
  listitem: 'list-item',
  table: 'table',
  row: 'row',
  cell: 'cell',
  gridcell: 'cell',
  link: 'link',
  img: 'image',
  form: 'form',
  dialog: 'dialog',
  alertdialog: 'dialog',
}

function text(value: string | null | undefined): string | null {
  const normalized = value?.replace(/\s+/g, ' ').trim() ?? ''
  return normalized || null
}

function labelled(element: Element): string | null {
  const direct = text(element.getAttribute('aria-label'))
  if (direct) return direct
  const ids = element.getAttribute('aria-labelledby')?.split(/\s+/) ?? []
  const aria = text(ids.map((id) => document.getElementById(id)?.textContent ?? '').join(' '))
  if (aria) return aria
  if (
    element instanceof HTMLInputElement ||
    element instanceof HTMLTextAreaElement ||
    element instanceof HTMLSelectElement
  ) {
    return text([...(element.labels ?? [])].map((label) => label.textContent ?? '').join(' '))
  }
  return text(element.getAttribute('alt') ?? element.getAttribute('title'))
}

function described(element: Element): string | null {
  const direct = text(element.getAttribute('aria-description'))
  if (direct) return direct
  const ids = element.getAttribute('aria-describedby')?.split(/\s+/) ?? []
  return text(ids.map((id) => document.getElementById(id)?.textContent ?? '').join(' '))
}

function hidden(element: Element): boolean {
  if (
    element.hasAttribute('hidden') ||
    element.hasAttribute('inert') ||
    element.getAttribute('aria-hidden') === 'true'
  )
    return true
  const style = getComputedStyle(element)
  return style.display === 'none' || style.visibility === 'hidden'
}

function directText(element: Element): string | null {
  return text(
    [...element.childNodes]
      .filter((node) => node.nodeType === Node.TEXT_NODE)
      .map((node) => node.textContent ?? '')
      .join(' '),
  )
}

export function captureDocument(request: CaptureRequest): BrowserDocumentCapturePayload {
  const before = documentRevision(request.documentId)
  if (request.expectedRevision && request.expectedRevision !== before)
    throw new Error('The browser document revision changed.')
  let count = 0
  let nodeLimitReached = false
  const excluded = { password: 0, hidden: 0, nonContent: 0 }
  const elementIds = new WeakMap<Element, string>()

  const visit = (element: Element): BrowserSemanticNode[] => {
    const tag = element.tagName.toLowerCase()
    if (['script', 'style', 'template', 'noscript'].includes(tag)) {
      excluded.nonContent += 1
      return []
    }
    if (hidden(element)) {
      excluded.hidden += 1
      return []
    }
    if (
      element instanceof HTMLInputElement &&
      (element.type === 'password' || element.type === 'hidden')
    ) {
      excluded.password += 1
      return []
    }
    const role = element.getAttribute('role')
    const type = nodeTags[tag] ?? (role ? (roleTypes[role] ?? 'control') : null)
    if (!type) {
      const ownText = directText(element)
      if (!ownText) return [...element.children].flatMap(visit)
      if (request.maxNodes !== null && count >= request.maxNodes) {
        nodeLimitReached = true
        return []
      }
      const id = `n${++count}`
      elementIds.set(element, id)
      return [
        {
          id,
          type: 'paragraph',
          children: [...element.children].flatMap(visit),
          role: null,
          name: null,
          description: null,
          text: ownText,
          language: text(element.getAttribute('lang')),
          attributes: {
            level: null,
            href: null,
            src: null,
            placeholder: null,
            inputType: null,
            value: null,
            checked: null,
            selected: null,
            expanded: null,
            disabled: false,
            required: false,
            readOnly: false,
            editable: false,
            colSpan: null,
            rowSpan: null,
            childDocumentId: null,
          },
        },
      ]
    }
    if (request.maxNodes !== null && count >= request.maxNodes) {
      nodeLimitReached = true
      return []
    }
    const id = `n${++count}`
    elementIds.set(element, id)
    const children = [...element.children].flatMap(visit)
    const control =
      element instanceof HTMLInputElement ||
      element instanceof HTMLTextAreaElement ||
      element instanceof HTMLSelectElement
    const editable = control
      ? !element.disabled && !(element instanceof HTMLSelectElement) && !element.readOnly
      : element instanceof HTMLElement && element.isContentEditable
    const value = control
      ? element instanceof HTMLSelectElement
        ? element.value
        : element.value
      : element instanceof HTMLElement && element.isContentEditable
        ? text(element.innerText)
        : null
    return [
      {
        id,
        type,
        children,
        role: text(role),
        name: labelled(element),
        description: described(element),
        text: directText(element),
        language: text(element.getAttribute('lang')),
        attributes: {
          level: /^h[1-6]$/.test(tag) ? Number(tag[1]) : null,
          href: element instanceof HTMLAnchorElement ? element.href : null,
          src:
            element instanceof HTMLImageElement || element instanceof HTMLIFrameElement
              ? element.src
              : null,
          placeholder:
            element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement
              ? element.placeholder || null
              : null,
          inputType: element instanceof HTMLInputElement ? element.type : null,
          value: value ?? null,
          checked:
            element instanceof HTMLInputElement && ['checkbox', 'radio'].includes(element.type)
              ? element.checked
              : null,
          selected: element instanceof HTMLOptionElement ? element.selected : null,
          expanded: element.hasAttribute('aria-expanded')
            ? element.getAttribute('aria-expanded') === 'true'
            : null,
          disabled: control ? element.disabled : element.hasAttribute('disabled'),
          required: control ? element.required : element.hasAttribute('required'),
          readOnly:
            element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement
              ? element.readOnly
              : false,
          editable,
          colSpan: element instanceof HTMLTableCellElement ? element.colSpan : null,
          rowSpan: element instanceof HTMLTableCellElement ? element.rowSpan : null,
          childDocumentId: null,
        },
      },
    ]
  }

  const roots = visit(document.body ?? document.documentElement)
  const closestId = (node: Node | null): string | null => {
    let element = node instanceof Element ? node : (node?.parentElement ?? null)
    while (element) {
      const id = elementIds.get(element)
      if (id) return id
      element = element.parentElement
    }
    return null
  }
  const active = document.activeElement
  const focusedNodeId = closestId(active)
  const selection = getSelection()
  let selectionValue: BrowserPageInteraction['selection'] = { status: 'empty' }
  if (
    (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) &&
    active.type !== 'password' &&
    active.selectionStart !== null &&
    active.selectionEnd !== null &&
    active.selectionStart !== active.selectionEnd &&
    focusedNodeId
  ) {
    selectionValue = {
      status: 'present',
      text: active.value.slice(active.selectionStart, active.selectionEnd),
      start: {
        documentId: request.documentId,
        nodeId: focusedNodeId,
        offset: active.selectionStart,
      },
      end: {
        documentId: request.documentId,
        nodeId: focusedNodeId,
        offset: active.selectionEnd,
      },
    }
  } else if (selection && !selection.isCollapsed && selection.rangeCount) {
    const range = selection.getRangeAt(0)
    const startId = closestId(range.startContainer)
    const endId = closestId(range.endContainer)
    if (startId && endId) {
      selectionValue = {
        status: 'present',
        text: selection.toString(),
        start: { documentId: request.documentId, nodeId: startId, offset: range.startOffset },
        end: { documentId: request.documentId, nodeId: endId, offset: range.endOffset },
      }
    } else selectionValue = { status: 'unavailable' }
  }
  const isEditor =
    active instanceof HTMLInputElement ||
    active instanceof HTMLTextAreaElement ||
    (active instanceof HTMLElement && active.isContentEditable)
  const editor =
    isEditor && focusedNodeId
      ? {
          nodeId: focusedNodeId,
          kind:
            active instanceof HTMLInputElement
              ? ('input' as const)
              : active instanceof HTMLTextAreaElement
                ? ('textarea' as const)
                : ('contenteditable' as const),
          value:
            active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement
              ? active.value
              : active.innerText,
          selectionStart:
            active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement
              ? active.selectionStart
              : null,
          selectionEnd:
            active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement
              ? active.selectionEnd
              : null,
        }
      : null
  const geometry = inspectInteraction({
    type: 'browser-context-inspect',
    activationId: request.activationId,
    documentId: request.documentId,
    includeInteraction: true,
  }).interaction!
  const interaction: BrowserPageInteraction | null = request.includeInteraction
    ? {
        focusedDocumentId: request.documentId,
        focusedNodeId,
        selection: selectionValue,
        editor,
        caret:
          editor && focusedNodeId
            ? { documentId: request.documentId, nodeId: focusedNodeId, offset: editor.selectionEnd }
            : null,
        currentBlockId: focusedNodeId,
        currentSectionId: focusedNodeId,
        geometry,
        anchorRect:
          geometry.selection.rectangles[0] ??
          geometry.focusedElement.caretRect ??
          geometry.focusedElement.bounds,
      }
    : null
  const after = documentRevision(request.documentId)
  if (before !== after) throw new Error('The browser document changed during capture.')
  const origin = location.origin === 'null' ? location.protocol : location.origin
  const documentValue: BrowserDocument = {
    documentId: request.documentId,
    revision: after,
    frameId: request.frameId,
    parentFrameId: request.parentFrameId,
    parentDocumentId: request.parentDocumentId,
    url: location.href,
    origin,
    access: { status: 'captured' },
    viewport: {
      width: innerWidth,
      height: innerHeight,
      devicePixelRatio,
      visualViewport: {
        offsetLeft: visualViewport?.offsetLeft ?? 0,
        offsetTop: visualViewport?.offsetTop ?? 0,
        width: visualViewport?.width ?? innerWidth,
        height: visualViewport?.height ?? innerHeight,
        scale: visualViewport?.scale ?? 1,
      },
    },
    roots,
  }
  return browserDocumentCapturePayloadSchema.parse({
    document: documentValue,
    pageMetadata: {
      title: document.title,
      language: document.documentElement.lang,
      description:
        document.querySelector<HTMLMetaElement>('meta[name="description"]')?.content ?? null,
      canonicalUrl: document.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.href ?? null,
    },
    interaction,
    excluded,
    nodeLimitReached,
  })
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

function base64(bytes: Uint8Array): string {
  let binary = ''
  for (let offset = 0; offset < bytes.length; offset += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000))
  return btoa(binary)
}

export async function createDocumentTransfer(
  payload: BrowserDocumentCapturePayload,
): Promise<BrowserCaptureManifest> {
  const bytes = new TextEncoder().encode(JSON.stringify(payload))
  const chunks: Uint8Array[] = []
  for (
    let offset = 0;
    offset < bytes.length || offset === 0;
    offset += browserCaptureChunkPayloadBytes
  )
    chunks.push(bytes.slice(offset, offset + browserCaptureChunkPayloadBytes))
  const transferId = crypto.randomUUID()
  transfers.set(transferId, {
    chunks,
    hashes: await Promise.all(chunks.map(hash)),
    expiresAt: Date.now() + browserCaptureTransferTtlMs,
    served: new Set(),
  })
  return {
    transferId,
    schema: 'browser-page-context',
    schemaVersion: 1,
    encoding: 'base64',
    byteLength: bytes.length,
    chunkCount: chunks.length,
    sha256: await hash(bytes),
  }
}

export function readDocumentChunk(transferId: string, index: number): BrowserCaptureChunkResult {
  const transfer = transfers.get(transferId)
  if (!transfer || transfer.expiresAt < Date.now()) {
    transfers.delete(transferId)
    throw new Error('The document capture transfer expired.')
  }
  const chunk = transfer.chunks[index]
  if (!chunk) throw new Error('The document capture chunk does not exist.')
  transfer.served.add(index)
  const result = {
    transferId,
    index,
    chunkCount: transfer.chunks.length,
    byteLength: chunk.length,
    sha256: transfer.hashes[index]!,
    data: base64(chunk),
  }
  if (transfer.served.size === transfer.chunks.length) transfers.delete(transferId)
  return result
}
