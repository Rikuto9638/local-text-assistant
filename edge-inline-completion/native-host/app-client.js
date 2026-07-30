// Local Text Assistant (Electron アプリ) への JSON-RPC クライアント。
//
// トランスポートは Windows 名前付きパイプ (`\\.\pipe\...`)、
// フレーミングは LSP と同じ `Content-Length: <bytes>\r\n\r\n<json>` 形式。
// アプリ側は vscode-jsonrpc の StreamMessageReader / StreamMessageWriter を
// そのままパイプの socket に接続すれば実装できる。
//
// このクライアントは「プロンプトを組まない」。ページから集めた素材を構造化した
// まま送り、プロンプト構築・推論パラメータ・モデル選択はすべてアプリ側が持つ。

'use strict'

const net = require('node:net')

const CONTENT_LENGTH_PATTERN = /^Content-Length:\s*(\d+)\s*$/i
const HEADER_SEPARATOR = '\r\n\r\n'

// アプリが返す JSON-RPC エラーコード → 呼び出し側で扱う理由コード。
// -32768〜-32000 は JSON-RPC の予約帯なので、アプリ固有のコードは -31000 番台を使う。
// キャンセルの -32800 は LSP (vscode-jsonrpc の RequestCancelled) の慣例に合わせる。
const ERROR_REASONS = new Map([
  [-31001, 'modelNotLoaded'],
  [-31002, 'featureDisabled'],
  [-31003, 'busy'],
  [-32800, 'cancelled'],
])

class AppUnavailableError extends Error {
  constructor(message, reason) {
    super(message)
    this.name = 'AppUnavailableError'
    this.reason = reason
  }
}

class AppRequestError extends Error {
  constructor(message, reason) {
    super(message)
    this.name = 'AppRequestError'
    this.reason = reason
  }
}

class AppClient {
  /**
   * @param {{ pipeName: string, connectTimeoutMs?: number, requestTimeoutMs?: number, log?: (...args: unknown[]) => void }} options
   */
  constructor(options) {
    this.pipeName = options.pipeName
    this.connectTimeoutMs = options.connectTimeoutMs ?? 1000
    this.requestTimeoutMs = options.requestTimeoutMs ?? 12000
    this.log = options.log ?? (() => {})

    this.socket = null
    this.connecting = null
    this.buffer = Buffer.alloc(0)
    this.expectedLength = null
    this.nextId = 1
    this.pending = new Map() // jsonrpc id -> { resolve, reject, timer }
  }

  /**
   * リクエストを送り、`{ id, promise }` を返す。
   * `id` は {@link cancel} に渡す JSON-RPC 側の ID。
   */
  call(method, params) {
    const id = this.nextId++
    const promise = this.#dispatchCall(id, method, params)
    return { id, promise }
  }

  /** 進行中のリクエストのキャンセルをアプリへ通知する (LSP と同じ `$/cancelRequest`)。 */
  cancel(id) {
    if (!this.pending.has(id)) return false
    try {
      this.#write({ jsonrpc: '2.0', method: '$/cancelRequest', params: { id } })
      return true
    } catch (error) {
      this.log('cancel failed', error.message)
      return false
    }
  }

  close() {
    this.#rejectAll(new AppUnavailableError('接続を閉じました。', 'closed'))
    this.socket?.destroy()
    this.socket = null
  }

  async #dispatchCall(id, method, params) {
    await this.#ensureSocket()

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        // アプリ側の生成も止めるため、pending から外す前にキャンセルを通知する。
        this.cancel(id)
        this.pending.delete(id)
        reject(new AppRequestError('アプリへのリクエストがタイムアウトしました。', 'timeout'))
      }, this.requestTimeoutMs)

      this.pending.set(id, { resolve, reject, timer })

      try {
        this.#write({ jsonrpc: '2.0', id, method, params })
      } catch (error) {
        clearTimeout(timer)
        this.pending.delete(id)
        reject(new AppUnavailableError(`アプリへ送信できません: ${error.message}`, 'writeFailed'))
      }
    })
  }

  // -------------------------------------------------------------
  // 接続管理 (要求時に遅延接続し、切断されたら次の要求で再接続する)
  // -------------------------------------------------------------

  #ensureSocket() {
    if (this.socket && !this.socket.destroyed) {
      return Promise.resolve(this.socket)
    }
    if (this.connecting) {
      return this.connecting
    }

    const attempt = new Promise((resolve, reject) => {
      const socket = net.connect({ path: this.pipeName })
      const timer = setTimeout(() => {
        socket.destroy()
        reject(
          new AppUnavailableError(
            `アプリへの接続がタイムアウトしました (${this.pipeName})。`,
            'connectTimeout',
          ),
        )
      }, this.connectTimeoutMs)

      socket.once('connect', () => {
        clearTimeout(timer)
        this.socket = socket
        this.buffer = Buffer.alloc(0)
        this.expectedLength = null
        socket.on('data', (chunk) => this.#onData(chunk))
        socket.on('close', () => this.#onClose())
        socket.on('error', (error) => this.log('socket error', error.message))
        this.log('connected', this.pipeName)
        resolve(socket)
      })

      socket.once('error', (error) => {
        clearTimeout(timer)
        socket.destroy()
        reject(
          new AppUnavailableError(
            `アプリに接続できません (${this.pipeName}): ${error.message}`,
            'notRunning',
          ),
        )
      })
    })

    this.connecting = attempt
    const clear = () => {
      if (this.connecting === attempt) this.connecting = null
    }
    attempt.then(clear, clear)
    return attempt
  }

  #onClose() {
    this.socket = null
    this.#rejectAll(new AppUnavailableError('アプリとの接続が切断されました。', 'disconnected'))
  }

  #rejectAll(error) {
    for (const [, entry] of this.pending) {
      clearTimeout(entry.timer)
      entry.reject(error)
    }
    this.pending.clear()
  }

  // -------------------------------------------------------------
  // フレーミング (Content-Length ヘッダー + JSON 本文)
  // -------------------------------------------------------------

  #write(message) {
    const socket = this.socket
    if (!socket || socket.destroyed) {
      throw new Error('接続がありません。')
    }
    const body = Buffer.from(JSON.stringify(message), 'utf8')
    socket.write(`Content-Length: ${body.length}${HEADER_SEPARATOR}`, 'ascii')
    socket.write(body)
  }

  #onData(chunk) {
    this.buffer = Buffer.concat([this.buffer, chunk])

    while (true) {
      if (this.expectedLength === null) {
        const headerEnd = this.buffer.indexOf(HEADER_SEPARATOR)
        if (headerEnd < 0) return

        const header = this.buffer.subarray(0, headerEnd).toString('ascii')
        this.buffer = this.buffer.subarray(headerEnd + HEADER_SEPARATOR.length)

        let length = null
        for (const line of header.split('\r\n')) {
          const matched = CONTENT_LENGTH_PATTERN.exec(line)
          if (matched) length = Number(matched[1])
        }
        if (length === null) {
          this.log('invalid header', header)
          this.socket?.destroy()
          return
        }
        this.expectedLength = length
      }

      if (this.buffer.length < this.expectedLength) return

      const body = this.buffer.subarray(0, this.expectedLength).toString('utf8')
      this.buffer = this.buffer.subarray(this.expectedLength)
      this.expectedLength = null
      this.#handleMessage(body)
    }
  }

  #handleMessage(body) {
    let message
    try {
      message = JSON.parse(body)
    } catch (error) {
      this.log('invalid json from app', error.message)
      return
    }

    // アプリからの通知 (進捗など) は現状使用しないので無視する。
    if (message.id === undefined || message.id === null) return

    const entry = this.pending.get(message.id)
    if (!entry) return
    this.pending.delete(message.id)
    clearTimeout(entry.timer)

    if (message.error) {
      const reason = ERROR_REASONS.get(message.error.code) ?? 'appError'
      entry.reject(
        new AppRequestError(message.error.message || 'アプリがエラーを返しました。', reason),
      )
      return
    }
    entry.resolve(message.result)
  }
}

module.exports = { AppClient, AppRequestError, AppUnavailableError }
