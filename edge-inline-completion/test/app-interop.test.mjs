// ホスト <-> アプリ間の相互運用テスト。
//
// `native-host/app-client.js` のフレーミングは手書きなので、アプリ側が使う
// `vscode-jsonrpc` の SocketMessageReader / SocketMessageWriter と本当に噛み合うかを
// 実物同士で確認する。protocol.test.mjs はホスト側だけをテストしており、
// そこで使う偽アプリも手書きなので、両方が同じ勘違いをしていても気づけない。
//
// アプリ側の待ち受けは apps/desktop/src/main/integrations/inline-completion/server.ts と
// 同じ組み立て (net.createServer + createMessageConnection + Socket*Message*) を再現する。
//
// 実行 (リポジトリルートで pnpm install 済みであること):
//   node test/app-interop.test.mjs

import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const repositoryRoot = path.join(__dirname, '..', '..')

// vscode-jsonrpc はアプリ (apps/desktop) の依存なので、そこを基準に解決する。
// package exports (`./node`) を通すため、パス直指定ではなくパッケージ指定で読む。
let jsonrpc
try {
  const requireFromApp = createRequire(path.join(repositoryRoot, 'apps/desktop/package.json'))
  jsonrpc = requireFromApp('vscode-jsonrpc/node')
} catch {
  console.log(
    'skip - vscode-jsonrpc が見つかりません (リポジトリルートで pnpm install してください)',
  )
  process.exit(0)
}

const { AppClient } = await import('../native-host/app-client.js')

const REQUEST_CANCELLED = -32800
const MODEL_NOT_LOADED = -31001

function pipeName(suffix) {
  return process.platform === 'win32'
    ? `\\\\.\\pipe\\lic-interop-${process.pid}-${suffix}`
    : path.join(os.tmpdir(), `lic-interop-${process.pid}-${suffix}.sock`)
}

/** server.ts と同じ待ち受け方でアプリ役を立てる。 */
function createApp(socketPath, handler) {
  const server = net.createServer((socket) => {
    const connection = jsonrpc.createMessageConnection(
      new jsonrpc.SocketMessageReader(socket),
      new jsonrpc.SocketMessageWriter(socket),
    )
    connection.onRequest('completion.complete', handler)
    connection.listen()
  })

  return {
    listen: () => new Promise((resolve) => server.listen(socketPath, resolve)),
    close: () => new Promise((resolve) => server.close(() => resolve())),
  }
}

async function main() {
  const socketPath = pipeName('main')
  let tokenWasCancelled = false

  const app = createApp(socketPath, async (params, token) => {
    if (params.text.before === 'slow') {
      for (let i = 0; i < 100 && !token.isCancellationRequested; i += 1) {
        await new Promise((resolve) => setTimeout(resolve, 20))
      }
      tokenWasCancelled = token.isCancellationRequested
      throw new jsonrpc.ResponseError(REQUEST_CANCELLED, 'The completion was cancelled.')
    }
    if (params.text.before === 'no model') {
      throw new jsonrpc.ResponseError(MODEL_NOT_LOADED, 'No model is loaded.')
    }
    return {
      candidates: [{ text: 'っております。' }],
      model: { modelId: 'phi-4-mini', variantId: 'phi-4-mini-cuda-gpu' },
      truncated: false,
    }
  })
  await app.listen()

  const client = new AppClient({
    pipeName: socketPath,
    connectTimeoutMs: 1000,
    requestTimeoutMs: 8000,
  })

  try {
    // 1. vscode-jsonrpc が書いたフレームを手書きクライアントが読めること
    const result = await client.call('completion.complete', {
      source: 'app-interop.test',
      maxCandidates: 1,
      text: { before: 'お世話にな', after: '' },
      context: { url: 'https://example.test/', title: 'テスト' },
    }).promise
    assert.equal(result.candidates[0].text, 'っております。')
    assert.equal(result.model.modelId, 'phi-4-mini')
    console.log('ok 1 - vscode-jsonrpc の応答を読める')

    // 2. アプリ固有のエラーコードが理由コードへ変換されること
    const failure = await client
      .call('completion.complete', { text: { before: 'no model', after: '' } })
      .promise.then(
        () => null,
        (error) => error,
      )
    assert.equal(failure?.reason, 'modelNotLoaded', '-31001 が modelNotLoaded になること')
    console.log('ok 2 - アプリ固有のエラーコードを解釈できる')

    // 3. $/cancelRequest が CancellationToken を発火させること
    const slow = client.call('completion.complete', { text: { before: 'slow', after: '' } })
    await new Promise((resolve) => setTimeout(resolve, 200))
    assert.equal(client.cancel(slow.id), true, 'キャンセルを送れること')
    const cancelled = await slow.promise.then(
      () => null,
      (error) => error,
    )
    assert.equal(cancelled?.reason, 'cancelled')
    assert.equal(tokenWasCancelled, true, 'アプリ側の CancellationToken が発火すること')
    console.log('ok 3 - $/cancelRequest が CancellationToken を発火させる')

    console.log('\n相互運用テストに合格しました (3/3)')
  } finally {
    client.close()
    await app.close()
  }
}

main().catch((error) => {
  console.error('テスト失敗:', error.message)
  process.exit(1)
})
