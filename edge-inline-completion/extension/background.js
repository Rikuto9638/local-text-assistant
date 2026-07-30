// Service worker: content script からの補完リクエストを Native Messaging ホストへ中継する。
//
// content script はタブごとに独立しているため、リクエストの識別には content script が
// 発行した UUID (requestId) を使い、ここでホスト側の連番 ID に対応付ける。
// キャンセルはその対応表を引いてホストへ転送する。

const HOST_NAME = 'com.localassistant.inline_completion'
const REQUEST_TIMEOUT_MS = 15000

let port = null
let nextId = 1
const pending = new Map() // ホスト側 ID -> { resolve, reject, timer }
const hostIdByRequestId = new Map() // content script の requestId -> ホスト側 ID

function ensurePort() {
  if (port) return port
  port = chrome.runtime.connectNative(HOST_NAME)

  port.onMessage.addListener((msg) => {
    const entry = pending.get(msg.id)
    if (!entry) return
    pending.delete(msg.id)
    clearTimeout(entry.timer)
    entry.resolve(msg)
  })

  port.onDisconnect.addListener(() => {
    const reason = chrome.runtime.lastError?.message || 'native host disconnected'
    for (const entry of pending.values()) {
      clearTimeout(entry.timer)
      entry.reject(new Error(reason))
    }
    pending.clear()
    hostIdByRequestId.clear()
    port = null
  })

  return port
}

function requestCompletion(requestId, payload) {
  const id = nextId++
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id)
      hostIdByRequestId.delete(requestId)
      reject(new Error('native host timeout'))
    }, REQUEST_TIMEOUT_MS)
    pending.set(id, {
      resolve: (msg) => {
        hostIdByRequestId.delete(requestId)
        resolve(msg)
      },
      reject: (error) => {
        hostIdByRequestId.delete(requestId)
        reject(error)
      },
      timer,
    })
    hostIdByRequestId.set(requestId, id)
    try {
      ensurePort().postMessage({ id, type: 'complete', payload })
    } catch (e) {
      clearTimeout(timer)
      pending.delete(id)
      hostIdByRequestId.delete(requestId)
      reject(e)
    }
  })
}

// 進行中の推論をアプリ側でも打ち切る。ローカルモデルは同時に 1 件しか処理できないため、
// 破棄する候補のためにモデルを占有させない。
function cancelCompletion(requestId) {
  const hostId = hostIdByRequestId.get(requestId)
  if (hostId === undefined) return false
  hostIdByRequestId.delete(requestId)

  const entry = pending.get(hostId)
  if (entry) {
    clearTimeout(entry.timer)
    pending.delete(hostId)
  }

  try {
    ensurePort().postMessage({ id: nextId++, type: 'cancel', cancelId: hostId })
    return true
  } catch {
    return false
  }
}

chrome.runtime.onMessage.addListener((req, _sender, sendResponse) => {
  if (req?.type === 'cancel') {
    sendResponse({ ok: cancelCompletion(req.requestId) })
    return false
  }
  if (req?.type !== 'complete') return false

  requestCompletion(req.requestId, req.payload)
    .then((msg) =>
      sendResponse({
        ok: true,
        completion: String(msg.completion ?? ''),
        candidates: Array.isArray(msg.candidates) ? msg.candidates : [],
        model: msg.model ?? null,
        reason: msg.reason ?? null,
      }),
    )
    .catch((e) => sendResponse({ ok: false, error: e.message }))
  return true // 非同期で sendResponse する
})
