// Service worker: content script からの補完リクエストを Native Messaging ホストへ中継する。

const HOST_NAME = 'com.localassistant.inline_completion'
const REQUEST_TIMEOUT_MS = 15000

let port = null
let nextId = 1
const pending = new Map() // id -> { resolve, reject, timer }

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
    port = null
  })

  return port
}

function requestCompletion(payload) {
  const id = nextId++
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id)
      reject(new Error('native host timeout'))
    }, REQUEST_TIMEOUT_MS)
    pending.set(id, { resolve, reject, timer })
    try {
      ensurePort().postMessage({ id, type: 'complete', payload })
    } catch (e) {
      clearTimeout(timer)
      pending.delete(id)
      reject(e)
    }
  })
}

chrome.runtime.onMessage.addListener((req, _sender, sendResponse) => {
  if (req?.type !== 'complete') return false
  requestCompletion(req.payload)
    .then((msg) => sendResponse({ ok: true, completion: String(msg.completion ?? '') }))
    .catch((e) => sendResponse({ ok: false, error: e.message }))
  return true // 非同期で sendResponse する
})
