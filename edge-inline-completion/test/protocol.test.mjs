// Native Messaging ホストのプロトコルテスト。
// ホストをモックモードで起動し、長さプレフィックス付き JSON の送受信を検証する。
// 実行: node test/protocol.test.mjs

import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import assert from 'node:assert/strict'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const HOST_PATH = path.join(__dirname, '..', 'native-host', 'host.js')
const TIMEOUT_MS = 5000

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

async function main() {
  const host = spawn(process.execPath, [HOST_PATH, '--mock'], {
    stdio: ['pipe', 'pipe', 'inherit'],
  })
  const read = createReader(host.stdout)

  try {
    // 1. ping / pong
    host.stdin.write(frame({ id: 1, type: 'ping' }))
    const pong = await read()
    assert.equal(pong.id, 1, 'ping の id が一致すること')
    assert.equal(pong.pong, true, 'pong が返ること')
    console.log('ok 1 - ping/pong')

    // 2. モック補完 (ルールに一致)
    host.stdin.write(frame({ id: 2, type: 'complete', payload: { textBefore: 'hello' } }))
    const res2 = await read()
    assert.equal(res2.id, 2)
    assert.equal(res2.completion, ', world!', 'hello の補完が返ること')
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

    console.log('\nすべてのテストに合格しました (6/6)')
  } finally {
    host.stdin.end()
    host.kill()
  }
}

main().catch((e) => {
  console.error('テスト失敗:', e.message)
  process.exit(1)
})
