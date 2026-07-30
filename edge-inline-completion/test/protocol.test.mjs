// Native Messaging ホストのプロトコルテスト。
//
// 検証する範囲:
//   1〜6  拡張機能 <-> ホスト間 (長さプレフィックス付き JSON) のフレーミングと mock モード
//   7〜11 ホスト <-> アプリ間 (名前付きパイプ + Content-Length + JSON-RPC) の app モード
//
// app モードのテストでは、アプリの代わりにテスト内でパイプサーバーを立てて
// `completion.complete` / `$/cancelRequest` の受け答えを検証する。
//
// 実行: node test/protocol.test.mjs

import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import net from 'node:net'
import os from 'node:os'
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const HOST_PATH = path.join(__dirname, '..', 'native-host', 'host.js')
const TIMEOUT_MS = 5000

const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'lic-test-'))

// ---------------------------------------------------------------
// 拡張機能側のフレーミング (4 バイト LE 長さプレフィックス)
// ---------------------------------------------------------------

function frame(obj) {
  const json = Buffer.from(JSON.stringify(obj), 'utf8')
  const header = Buffer.alloc(4)
  header.writeUInt32LE(json.length, 0)
  return Buffer.concat([header, json])
}

function createReader(stream) {
  let buffer = Buffer.alloc(0)
  const queue = []
  const waiters = []
  stream.on('data', (chunk) => {
    buffer = Buffer.concat([buffer, chunk])
    while (buffer.length >= 4) {
      const len = buffer.readUInt32LE(0)
      if (buffer.length < 4 + len) break
      const msg = JSON.parse(buffer.subarray(4, 4 + len).toString('utf8'))
      buffer = buffer.subarray(4 + len)
      const waiter = waiters.shift()
      if (waiter) waiter(msg)
      else queue.push(msg)
    }
  })
  return () =>
    new Promise((resolve, reject) => {
      if (queue.length) return resolve(queue.shift())
      const timer = setTimeout(() => reject(new Error('応答がタイムアウトしました')), TIMEOUT_MS)
      waiters.push((msg) => {
        clearTimeout(timer)
        resolve(msg)
      })
    })
}

function startHost(extraArgs = []) {
  return spawn(process.execPath, [HOST_PATH, ...extraArgs], {
    stdio: ['pipe', 'pipe', 'inherit'],
  })
}

function writeConfig(name, config) {
  const configPath = path.join(temporaryDirectory, `${name}.json`)
  fs.writeFileSync(configPath, JSON.stringify(config), 'utf8')
  return configPath
}

// ---------------------------------------------------------------
// アプリ役のパイプサーバー (Content-Length + JSON-RPC 2.0)
// ---------------------------------------------------------------

function pipePath(name) {
  return process.platform === 'win32'
    ? `\\\\.\\pipe\\lic-test-${process.pid}-${name}`
    : path.join(temporaryDirectory, `${name}.sock`)
}

/**
 * @param {string} name パイプ名の識別子
 * @param {(message: object, respond: (response: object) => void, write: (message: object) => void) => void} onRequest
 *   `respond` は受信したリクエストの id へ返答する。`write` は任意のメッセージを送る
 *   (`$/cancelRequest` を受けて元リクエストへエラー応答する場合などに使う)。
 */
function createFakeApp(name, onRequest) {
  const socketPath = pipePath(name)
  const received = []

  const server = net.createServer((socket) => {
    let buffer = Buffer.alloc(0)
    let expected = null

    const write = (message) => {
      const body = Buffer.from(JSON.stringify(message), 'utf8')
      socket.write(`Content-Length: ${body.length}\r\n\r\n`, 'ascii')
      socket.write(body)
    }

    socket.on('data', (chunk) => {
      buffer = Buffer.concat([buffer, chunk])
      while (true) {
        if (expected === null) {
          const headerEnd = buffer.indexOf('\r\n\r\n')
          if (headerEnd < 0) return
          const header = buffer.subarray(0, headerEnd).toString('ascii')
          buffer = buffer.subarray(headerEnd + 4)
          const matched = /Content-Length:\s*(\d+)/i.exec(header)
          assert.ok(matched, 'Content-Length ヘッダーが付いていること')
          expected = Number(matched[1])
        }
        if (buffer.length < expected) return
        const message = JSON.parse(buffer.subarray(0, expected).toString('utf8'))
        buffer = buffer.subarray(expected)
        expected = null
        received.push(message)
        onRequest(
          message,
          (response) => write({ jsonrpc: '2.0', id: message.id, ...response }),
          write,
        )
      }
    })
  })

  return {
    socketPath,
    received,
    listen: () =>
      new Promise((resolve, reject) => {
        server.once('error', reject)
        server.listen(socketPath, resolve)
      }),
    close: () =>
      new Promise((resolve) => {
        server.close(() => resolve())
      }),
  }
}

function waitFor(predicate, message) {
  return new Promise((resolve, reject) => {
    const deadline = Date.now() + TIMEOUT_MS
    const tick = () => {
      if (predicate()) return resolve()
      if (Date.now() > deadline) return reject(new Error(message))
      setTimeout(tick, 20)
    }
    tick()
  })
}

// ---------------------------------------------------------------
// 1〜6: 拡張機能 <-> ホスト
// ---------------------------------------------------------------

async function testNativeMessagingProtocol() {
  const host = startHost(['--mock'])
  const read = createReader(host.stdout)

  try {
    // 1. ping / pong
    host.stdin.write(frame({ id: 1, type: 'ping' }))
    const pong = await read()
    assert.equal(pong.id, 1, 'ping の id が一致すること')
    assert.equal(pong.pong, true, 'pong が返ること')
    assert.equal(pong.mode, 'mock', '現在のモードが返ること')
    console.log('ok 1 - ping/pong')

    // 2. モック補完 (ルールに一致)
    host.stdin.write(frame({ id: 2, type: 'complete', payload: { textBefore: 'hello' } }))
    const res2 = await read()
    assert.equal(res2.id, 2)
    assert.equal(res2.completion, ', world!', 'hello の補完が返ること')
    assert.deepEqual(res2.candidates, [', world!'], 'candidates にも同じ候補が入ること')
    console.log('ok 2 - モック補完 (ルール一致)')

    // 3. モック補完 (日本語ルール)
    host.stdin.write(
      frame({
        id: 3,
        type: 'complete',
        payload: { textBefore: 'こんにちは' },
      }),
    )
    const res3 = await read()
    assert.equal(res3.completion, '、世界!', '日本語ルールの補完が返ること')
    console.log('ok 3 - モック補完 (日本語)')

    // 4. フォールバック補完
    host.stdin.write(
      frame({
        id: 4,
        type: 'complete',
        payload: { textBefore: 'any other text' },
      }),
    )
    const res4 = await read()
    assert.ok(
      typeof res4.completion === 'string' && res4.completion.length > 0,
      'フォールバック補完が空でないこと',
    )
    console.log('ok 4 - フォールバック補完')

    // 5. 未知のメッセージタイプはエラーを返す
    host.stdin.write(frame({ id: 5, type: 'bogus' }))
    const res5 = await read()
    assert.ok(res5.error, '未知タイプにはエラーが返ること')
    console.log('ok 5 - 未知タイプのエラー処理')

    // 6. 複数メッセージを 1 チャンクで送ってもフレーミングが崩れないこと
    host.stdin.write(
      Buffer.concat([frame({ id: 6, type: 'ping' }), frame({ id: 7, type: 'ping' })]),
    )
    const res6 = await read()
    const res7 = await read()
    assert.equal(res6.id, 6)
    assert.equal(res7.id, 7)
    console.log('ok 6 - 連結フレームの分割処理')
  } finally {
    host.stdin.end()
    host.kill()
  }
}

// ---------------------------------------------------------------
// 7: アプリ未起動時の扱い
// ---------------------------------------------------------------

async function testAppNotRunning() {
  const configPath = writeConfig('app-missing', {
    mode: 'app',
    pipeName: pipePath('nobody-listening'),
    connectTimeoutMs: 300,
    fallback: 'none',
    log: false,
  })
  const host = startHost(['--config', configPath])
  const read = createReader(host.stdout)

  try {
    host.stdin.write(frame({ id: 1, type: 'complete', payload: { textBefore: 'hello' } }))
    const res = await read()
    assert.equal(res.completion, '', 'アプリ未起動なら候補は空であること')
    assert.equal(res.reason, 'notRunning', '理由コードが notRunning であること')
    console.log('ok 7 - アプリ未起動時は理由コードを返す')
  } finally {
    host.stdin.end()
    host.kill()
  }
}

// ---------------------------------------------------------------
// 8: アプリ未起動 + fallback: "mock"
// ---------------------------------------------------------------

async function testAppFallbackToMock() {
  const configPath = writeConfig('app-fallback', {
    mode: 'app',
    pipeName: pipePath('nobody-listening'),
    connectTimeoutMs: 300,
    fallback: 'mock',
    log: false,
  })
  const host = startHost(['--config', configPath])
  const read = createReader(host.stdout)

  try {
    host.stdin.write(frame({ id: 1, type: 'complete', payload: { textBefore: 'hello' } }))
    const res = await read()
    assert.equal(res.completion, ', world!', 'fallback: mock ならモック補完が返ること')
    assert.equal(res.reason, 'notRunning', 'フォールバックした理由も併せて返ること')
    console.log('ok 8 - アプリ未起動時の mock フォールバック')
  } finally {
    host.stdin.end()
    host.kill()
  }
}

// ---------------------------------------------------------------
// 9〜10: アプリから候補を受け取る / エラーを受け取る
// ---------------------------------------------------------------

async function testAppCompletion() {
  const app = createFakeApp('complete', (message, respond) => {
    if (message.method !== 'completion.complete') return
    if (message.params.text.before === 'error please') {
      respond({ error: { code: -31001, message: 'モデルが読み込まれていません。' } })
      return
    }
    respond({
      result: {
        candidates: [{ text: ' から候補が届いた' }, { text: ' 第 2 候補' }],
        model: { modelId: 'phi-4-mini', variantId: 'phi-4-mini-cuda-gpu' },
        truncated: false,
      },
    })
  })
  await app.listen()

  const configPath = writeConfig('app-ok', {
    mode: 'app',
    pipeName: app.socketPath,
    connectTimeoutMs: 1000,
    maxCandidates: 2,
    fallback: 'none',
    log: false,
  })
  const host = startHost(['--config', configPath])
  const read = createReader(host.stdout)

  try {
    // 9. 正常系: アプリの candidates が拡張機能へ渡ること
    host.stdin.write(
      frame({
        id: 1,
        type: 'complete',
        payload: {
          textBefore: 'お世話にな',
          textAfter: '',
          context: { url: 'https://example.test/', title: 'テスト', field: { tag: 'textarea' } },
        },
      }),
    )
    const res = await read()
    assert.equal(res.completion, ' から候補が届いた', '先頭候補が completion になること')
    assert.deepEqual(
      res.candidates,
      [' から候補が届いた', ' 第 2 候補'],
      'maxCandidates までの候補が渡ること',
    )
    assert.equal(res.model.modelId, 'phi-4-mini', 'アプリが使ったモデルが渡ること')

    const request = app.received.find((m) => m.method === 'completion.complete')
    assert.equal(request.jsonrpc, '2.0', 'JSON-RPC 2.0 で送られること')
    assert.equal(request.params.text.before, 'お世話にな', '入力テキストがそのまま渡ること')
    assert.equal(request.params.context.url, 'https://example.test/', 'コンテキストが渡ること')
    assert.equal(request.params.source, 'edge-inline-completion', '送信元が明示されること')
    assert.ok(
      request.params.context.field !== undefined,
      'プロンプトではなく構造化コンテキストが渡ること',
    )
    console.log('ok 9 - アプリから候補を受け取る')

    // 10. アプリのエラーは理由コードに変換される
    host.stdin.write(frame({ id: 2, type: 'complete', payload: { textBefore: 'error please' } }))
    const errorRes = await read()
    assert.equal(errorRes.completion, '', 'エラー時は候補が空であること')
    assert.equal(errorRes.reason, 'modelNotLoaded', 'エラーコードが理由コードに変換されること')
    console.log('ok 10 - アプリのエラーを理由コードへ変換')
  } finally {
    host.stdin.end()
    host.kill()
    await app.close()
  }
}

// ---------------------------------------------------------------
// 11: キャンセルが $/cancelRequest としてアプリへ届くこと
// ---------------------------------------------------------------

async function testCancel() {
  let completionRequestId = null
  const app = createFakeApp('cancel', (message, _respond, write) => {
    if (message.method === 'completion.complete') {
      completionRequestId = message.id
      return // 応答は返さず、キャンセルを待つ
    }
    if (message.method === '$/cancelRequest') {
      // LSP と同じ作法: 元のリクエスト ID に対してキャンセル済みエラーを返す。
      write({
        jsonrpc: '2.0',
        id: message.params.id,
        error: { code: -32800, message: 'キャンセルされました。' },
      })
    }
  })
  await app.listen()

  const configPath = writeConfig('app-cancel', {
    mode: 'app',
    pipeName: app.socketPath,
    connectTimeoutMs: 1000,
    requestTimeoutMs: 4000,
    fallback: 'none',
    log: false,
  })
  const host = startHost(['--config', configPath])
  const read = createReader(host.stdout)

  try {
    host.stdin.write(frame({ id: 42, type: 'complete', payload: { textBefore: 'hello' } }))
    await waitFor(
      () => completionRequestId !== null,
      'アプリが completion.complete を受け取れませんでした',
    )

    host.stdin.write(frame({ id: 43, type: 'cancel', cancelId: 42 }))
    const cancelAck = await read()
    assert.equal(cancelAck.id, 43)
    assert.equal(cancelAck.cancelled, true, 'キャンセルが受理されること')

    await waitFor(
      () => app.received.some((m) => m.method === '$/cancelRequest'),
      'アプリへ $/cancelRequest が届きませんでした',
    )
    const cancelNotification = app.received.find((m) => m.method === '$/cancelRequest')
    assert.equal(
      cancelNotification.params.id,
      completionRequestId,
      'キャンセル対象の JSON-RPC ID が一致すること',
    )

    const completionRes = await read()
    assert.equal(completionRes.id, 42)
    assert.equal(completionRes.reason, 'cancelled', 'キャンセルされた旨が返ること')
    console.log('ok 11 - キャンセルがアプリへ転送される')
  } finally {
    host.stdin.end()
    host.kill()
    await app.close()
  }
}

async function main() {
  try {
    await testNativeMessagingProtocol()
    await testAppNotRunning()
    await testAppFallbackToMock()
    await testAppCompletion()
    await testCancel()
    console.log('\nすべてのテストに合格しました (11/11)')
  } finally {
    fs.rmSync(temporaryDirectory, { recursive: true, force: true })
  }
}

main().catch((e) => {
  console.error('テスト失敗:', e.message)
  process.exit(1)
})
