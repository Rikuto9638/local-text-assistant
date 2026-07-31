import {
  browserCaptureChunkPayloadBytes,
  browserCaptureTransferTtlMs,
  browserPageContextSchemaName,
  browserPageContextSchemaVersion,
  type BrowserCaptureChunkResult,
  type BrowserCaptureManifest,
  type BrowserPageContext,
} from '@local-text-assistant/protocols/providers/browser'

type Transfer = { chunks: Uint8Array[]; hashes: string[]; expiresAt: number; served: Set<number> }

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
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000))
  }
  return btoa(binary)
}

export class ContextTransferStore {
  private readonly transfers = new Map<string, Transfer>()

  async create(context: BrowserPageContext): Promise<BrowserCaptureManifest> {
    const bytes = new TextEncoder().encode(JSON.stringify(context))
    const chunks: Uint8Array[] = []
    for (
      let offset = 0;
      offset < bytes.length || offset === 0;
      offset += browserCaptureChunkPayloadBytes
    ) {
      chunks.push(bytes.slice(offset, offset + browserCaptureChunkPayloadBytes))
    }
    const transferId = crypto.randomUUID()
    this.transfers.set(transferId, {
      chunks,
      hashes: await Promise.all(chunks.map(hash)),
      expiresAt: Date.now() + browserCaptureTransferTtlMs,
      served: new Set(),
    })
    return {
      transferId,
      schema: browserPageContextSchemaName,
      schemaVersion: browserPageContextSchemaVersion,
      encoding: 'base64',
      byteLength: bytes.length,
      chunkCount: chunks.length,
      sha256: await hash(bytes),
    }
  }

  read(transferId: string, index: number): BrowserCaptureChunkResult {
    const transfer = this.transfers.get(transferId)
    if (!transfer || transfer.expiresAt < Date.now()) {
      this.transfers.delete(transferId)
      throw new Error('The browser page transfer expired.')
    }
    const chunk = transfer.chunks[index]
    if (!chunk) throw new Error('The browser page chunk does not exist.')
    transfer.served.add(index)
    const result = {
      transferId,
      index,
      chunkCount: transfer.chunks.length,
      byteLength: chunk.length,
      sha256: transfer.hashes[index]!,
      data: base64(chunk),
    }
    if (transfer.served.size === transfer.chunks.length) this.transfers.delete(transferId)
    return result
  }

  clear(): void {
    this.transfers.clear()
  }
}
