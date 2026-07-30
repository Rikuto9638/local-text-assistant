import net from 'node:net'
import {
  createMessageConnection,
  ResponseError,
  SocketMessageReader,
  SocketMessageWriter,
  type CancellationToken,
  type MessageConnection,
} from 'vscode-jsonrpc/node'

import { inlineCompletionRequestSchema, inlineCompletionMethods } from './protocol'
import { InlineCompletionError, type InlineCompletionService } from './service'

/**
 * ブラウザ拡張機能のネイティブメッセージングホストなど、外部プロセスからの
 * インライン補完リクエストを名前付きパイプで受け付ける JSON-RPC サーバー。
 *
 * プロトコルの詳細は `edge-inline-completion/README.md` を参照。
 * 名前付きパイプは既定で同一ユーザーのプロセスからのみ接続でき、TCP ポートを
 * 開かないためこの用途では素の HTTP より扱いやすい。
 */

export const INLINE_COMPLETION_PIPE_NAME = '\\\\.\\pipe\\local-text-assistant.inline-completion.v1'

/** LSP と同じキャンセル用エラーコード (vscode-jsonrpc の RequestCancelled)。 */
const REQUEST_CANCELLED = -32800

export type InlineCompletionServer = {
  start(): Promise<void>
  stop(): Promise<void>
}

export function createInlineCompletionServer(
  completions: InlineCompletionService,
  pipeName: string = INLINE_COMPLETION_PIPE_NAME,
): InlineCompletionServer {
  const connections = new Set<MessageConnection>()
  let server: net.Server | null = null

  function handleConnection(socket: net.Socket): void {
    const connection = createMessageConnection(
      new SocketMessageReader(socket),
      new SocketMessageWriter(socket),
      {
        error: (message) => console.error(`[inline-completion rpc] ${message}`),
        warn: (message) => console.warn(`[inline-completion rpc] ${message}`),
        info: (message) => console.info(`[inline-completion rpc] ${message}`),
        log: (message) => console.debug(`[inline-completion rpc] ${message}`),
      },
    )
    connections.add(connection)

    connection.onRequest(
      inlineCompletionMethods.complete,
      async (parameter: unknown, token: CancellationToken) => {
        const request = inlineCompletionRequestSchema.parse(parameter ?? {})
        try {
          const response = await completions.complete(request, () => token.isCancellationRequested)
          if (token.isCancellationRequested) {
            throw new ResponseError(REQUEST_CANCELLED, 'The completion was cancelled.')
          }
          return response
        } catch (error) {
          if (token.isCancellationRequested) {
            throw new ResponseError(REQUEST_CANCELLED, 'The completion was cancelled.')
          }
          if (error instanceof InlineCompletionError) {
            throw new ResponseError(error.code, error.message)
          }
          throw error
        }
      },
    )

    connection.onClose(() => {
      connections.delete(connection)
      connection.dispose()
    })
    connection.onError(([error]) => {
      console.error('Inline completion connection error.', error)
    })
    socket.on('error', (error) => {
      console.error('Inline completion socket error.', error)
    })
    connection.listen()
  }

  return {
    start(): Promise<void> {
      if (server) {
        return Promise.resolve()
      }
      if (process.platform !== 'win32') {
        // 名前付きパイプは Windows 前提。他プラットフォームでは何も公開しない。
        return Promise.resolve()
      }

      const listener = net.createServer(handleConnection)
      server = listener

      return new Promise((resolve) => {
        listener.once('error', (error) => {
          // 二重起動などで待ち受けに失敗しても、アプリ本体は動かし続ける。
          console.error('Could not open the inline completion pipe.', error)
          server = null
          listener.close()
          resolve()
        })
        listener.listen(pipeName, () => {
          console.info(`Inline completion pipe is listening on ${pipeName}.`)
          resolve()
        })
      })
    },

    async stop(): Promise<void> {
      const listener = server
      server = null
      for (const connection of connections) {
        connection.dispose()
      }
      connections.clear()
      if (!listener) {
        return
      }
      await new Promise<void>((resolve) => {
        listener.close(() => resolve())
      })
    },
  }
}
