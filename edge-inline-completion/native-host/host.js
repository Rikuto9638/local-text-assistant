#!/usr/bin/env node
// Native Messaging ホスト。
// Edge 拡張機能とローカルの補完プロバイダーの間に立つ「中継役」で、
// 自分では推論もプロンプト構築も行わない。
//
// stdin から 4 バイト LE の長さプレフィックス付き JSON を読み、
// 結果を同じ形式で stdout に返す。
//
// モードは config.json で切り替える:
//   mode: "app"    ... Local Text Assistant (Electron アプリ) から候補を受け取る (既定)
//   mode: "openai" ... OpenAI 互換エンドポイントに直接問い合わせる
//   mode: "mock"   ... 決め打ちの補完を返す (プロトコル・拡張機能のテスト用)

'use strict'

const fs = require('node:fs')
const path = require('node:path')

const { AppClient, AppRequestError, AppUnavailableError } = require('./app-client')
const { SYSTEM_PROMPT, buildUserPrompt } = require('./prompt')

const CONFIG_PATH = path.join(__dirname, 'config.json')
const LOG_PATH = path.join(__dirname, 'host.log')

const DEFAULT_CONFIG = {
  mode: 'app',
  // mode: "app" 用
  pipeName: '\\\\.\\pipe\\local-text-assistant.inline-completion.v1',
  connectTimeoutMs: 1000,
  requestTimeoutMs: 12000,
  maxCandidates: 1,
  // アプリに接続できないときの代替動作: "none" (候補なし) または "mock"
  fallback: 'none',
  // mode: "openai" 用
  endpoint: 'http://127.0.0.1:1234/v1/chat/completions',
  model: 'phi-4-mini',
  maxTokens: 48,
  // 共通
  maxCompletionChars: 500,
  log: false,
}

// `--config <path>` は自動テスト用。指定がなければ隣の config.json を読む。
function resolveConfigPath(argv) {
  const index = argv.indexOf('--config')
  if (index >= 0 && argv[index + 1]) return path.resolve(argv[index + 1])
  const inlineArgument = argv.find((value) => value.startsWith('--config='))
  return inlineArgument ? path.resolve(inlineArgument.slice('--config='.length)) : CONFIG_PATH
}

function loadConfig(configPath) {
  try {
    const raw = JSON.parse(fs.readFileSync(configPath, 'utf8'))
    return { ...DEFAULT_CONFIG, ...raw }
  } catch {
    return { ...DEFAULT_CONFIG }
  }
}

const config = loadConfig(resolveConfigPath(process.argv))
if (process.argv.includes('--mock')) config.mode = 'mock'

function log(...args) {
  if (!config.log) return
  const line = `[${new Date().toISOString()}] ${args
    .map((value) => (typeof value === 'string' ? value : JSON.stringify(value)))
    .join(' ')}\n`
  try {
    fs.appendFileSync(LOG_PATH, line)
  } catch {
    /* ignore */
  }
}

// ---------------------------------------------------------------
// フレーミング (Native Messaging プロトコル)
// ---------------------------------------------------------------

function sendMessage(obj) {
  const json = Buffer.from(JSON.stringify(obj), 'utf8')
  const header = Buffer.alloc(4)
  header.writeUInt32LE(json.length, 0)
  process.stdout.write(Buffer.concat([header, json]))
}

let buffer = Buffer.alloc(0)

process.stdin.on('data', (chunk) => {
  buffer = Buffer.concat([buffer, chunk])
  processBuffer()
})

process.stdin.on('end', () => {
  appClient?.close()
  process.exit(0)
})

function processBuffer() {
  while (buffer.length >= 4) {
    const len = buffer.readUInt32LE(0)
    if (buffer.length < 4 + len) return
    const body = buffer.subarray(4, 4 + len).toString('utf8')
    buffer = buffer.subarray(4 + len)
    let msg
    try {
      msg = JSON.parse(body)
    } catch (e) {
      log('parse error', e.message)
      continue
    }
    handleMessage(msg).catch((e) => {
      log('handler error', e.message)
      sendMessage({ id: msg.id, error: e.message, completion: '', candidates: [] })
    })
  }
}

// ---------------------------------------------------------------
// メッセージ処理 (拡張機能 → ホスト)
// ---------------------------------------------------------------

// 拡張機能側のリクエスト ID -> アプリ側の JSON-RPC ID。cancel の橋渡しに使う。
const inFlight = new Map()

async function handleMessage(msg) {
  log('recv', { id: msg.id, type: msg.type, mode: config.mode })

  switch (msg.type) {
    case 'ping':
      sendMessage({ id: msg.id, pong: true, mode: config.mode })
      return

    case 'cancel': {
      const target = inFlight.get(msg.cancelId)
      const cancelled = target !== undefined ? appClient?.cancel(target) === true : false
      log('cancel', { cancelId: msg.cancelId, cancelled })
      sendMessage({ id: msg.id, cancelled })
      return
    }

    case 'complete': {
      const result = await complete(msg.id, msg.payload || {})
      log('send', { id: msg.id, ...result })
      sendMessage({ id: msg.id, ...result })
      return
    }

    default:
      sendMessage({ id: msg.id, error: `unknown type: ${msg.type}`, completion: '' })
  }
}

/**
 * 候補を取得して、拡張機能へ返す形へ揃える。
 * 返り値の `completion` は「先頭候補」で、旧来の拡張機能との互換のために残している。
 */
async function complete(requestId, payload) {
  switch (config.mode) {
    case 'openai': {
      const text = await completeWithOpenAi(payload)
      return toResult([text], null)
    }
    case 'mock':
      return toResult([mockComplete(payload)], null)
    default:
      return completeWithApp(requestId, payload)
  }
}

function toResult(texts, model, extra = {}) {
  const candidates = texts
    .map((text) => trimCompletion(text))
    .filter((text) => text.length > 0)
    .slice(0, Math.max(1, config.maxCandidates))
  return { completion: candidates[0] ?? '', candidates, model, ...extra }
}

function trimCompletion(text) {
  return String(text ?? '')
    .replace(/^\s+/, ' ')
    .slice(0, config.maxCompletionChars)
}

// ---------------------------------------------------------------
// mode: "app" — Local Text Assistant から候補を受け取る
// ---------------------------------------------------------------

let appClient = null

function getAppClient() {
  if (!appClient) {
    appClient = new AppClient({
      pipeName: config.pipeName,
      connectTimeoutMs: config.connectTimeoutMs,
      requestTimeoutMs: config.requestTimeoutMs,
      log,
    })
  }
  return appClient
}

async function completeWithApp(requestId, payload) {
  const client = getAppClient()
  const request = {
    source: 'edge-inline-completion',
    maxCandidates: Math.max(1, config.maxCandidates),
    text: {
      before: String(payload.textBefore || ''),
      after: String(payload.textAfter || ''),
    },
    context: payload.context || {},
  }

  let call
  try {
    call = client.call('completion.complete', request)
  } catch (error) {
    return appFallback(payload, error)
  }

  inFlight.set(requestId, call.id)
  try {
    const result = await call.promise
    const texts = Array.isArray(result?.candidates)
      ? result.candidates.map((candidate) =>
          typeof candidate === 'string' ? candidate : candidate?.text,
        )
      : []
    return toResult(texts, result?.model ?? null, { truncated: result?.truncated === true })
  } catch (error) {
    return appFallback(payload, error)
  } finally {
    inFlight.delete(requestId)
  }
}

/**
 * アプリが起動していない / モデル未ロード / キャンセルなどの場合の扱い。
 * 候補を出せない理由を `reason` として拡張機能へ返す (拡張機能側は無視して構わない)。
 */
function appFallback(payload, error) {
  const reason =
    error instanceof AppUnavailableError || error instanceof AppRequestError
      ? error.reason
      : 'hostError'
  log('app unavailable', { reason, message: error.message })

  if (reason === 'cancelled') {
    return { completion: '', candidates: [], model: null, reason }
  }
  if (config.fallback === 'mock') {
    return toResult([mockComplete(payload)], null, { reason })
  }
  return { completion: '', candidates: [], model: null, reason, error: error.message }
}

// ---------------------------------------------------------------
// mode: "mock" — テスト用・決定的
// ---------------------------------------------------------------

const MOCK_RULES = [
  [/こんにちは$/u, '、世界!'],
  [/hello$/i, ', world!'],
  [/thank$/i, ' you for your message.'],
  [/お世話にな$/u, 'っております。'],
  [/よろしくお願いし$/u, 'ます。'],
]

function mockComplete(payload) {
  const text = String(payload.textBefore || '').trimEnd()
  if (!text) return ''
  for (const [pattern, completion] of MOCK_RULES) {
    if (pattern.test(text)) return completion
  }
  return ' (mock completion)'
}

// ---------------------------------------------------------------
// mode: "openai" — OpenAI 互換エンドポイントに直接問い合わせる
// ---------------------------------------------------------------

async function completeWithOpenAi(payload) {
  const res = await fetch(config.endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: config.model,
      max_tokens: config.maxTokens,
      temperature: 0.2,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: buildUserPrompt(payload) },
      ],
    }),
  })
  if (!res.ok) {
    throw new Error(`LLM endpoint error: ${res.status} ${res.statusText}`)
  }
  const data = await res.json()
  return data?.choices?.[0]?.message?.content ?? ''
}
