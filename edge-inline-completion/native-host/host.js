#!/usr/bin/env node
// Native Messaging ホスト。
// stdin から 4 バイト LE の長さプレフィックス付き JSON を読み、
// 補完結果を同じ形式で stdout に返す。
//
// モードは config.json で切り替える:
//   mode: "mock"   ... 決め打ちの補完を返す (プロトコル・拡張機能のテスト用)
//   mode: "openai" ... OpenAI 互換エンドポイント (Foundry Local / LM Studio 等) に問い合わせる

'use strict'

const fs = require('node:fs')
const path = require('node:path')

const CONFIG_PATH = path.join(__dirname, 'config.json')
const LOG_PATH = path.join(__dirname, 'host.log')

const DEFAULT_CONFIG = {
  mode: 'mock',
  endpoint: 'http://127.0.0.1:1234/v1/chat/completions',
  model: 'phi-4-mini',
  maxTokens: 48,
  log: false,
}

function loadConfig() {
  try {
    const raw = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'))
    return { ...DEFAULT_CONFIG, ...raw }
  } catch {
    return { ...DEFAULT_CONFIG }
  }
}

const config = loadConfig()
if (process.argv.includes('--mock')) config.mode = 'mock'

function log(...args) {
  if (!config.log) return
  const line = `[${new Date().toISOString()}] ${args
    .map((a) => (typeof a === 'string' ? a : JSON.stringify(a)))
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

process.stdin.on('end', () => process.exit(0))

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
      sendMessage({ id: msg.id, error: e.message, completion: '' })
    })
  }
}

// ---------------------------------------------------------------
// メッセージ処理
// ---------------------------------------------------------------

async function handleMessage(msg) {
  log('recv', { id: msg.id, type: msg.type, mode: config.mode })

  if (msg.type === 'ping') {
    sendMessage({ id: msg.id, pong: true })
    return
  }

  if (msg.type !== 'complete') {
    sendMessage({ id: msg.id, error: `unknown type: ${msg.type}` })
    return
  }

  const payload = msg.payload || {}
  const completion =
    config.mode === 'openai' ? await completeWithLlm(payload) : mockComplete(payload)

  log('send', { id: msg.id, completion })
  sendMessage({ id: msg.id, completion })
}

// ---------------------------------------------------------------
// モック補完 (テスト用・決定的)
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
// OpenAI 互換エンドポイントによる補完
// ---------------------------------------------------------------

function buildPrompt(payload) {
  const ctx = payload.context || {}
  const field = ctx.field || {}
  const scripts = ctx.scripts || {}
  const parts = [
    `# ページ情報`,
    `URL: ${ctx.url || ''}`,
    `タイトル: ${ctx.title || ''}`,
    ``,
    `# 入力フィールド`,
    `タグ: ${field.tag || ''} / name: ${field.name || ''} / ラベル: ${field.label || ''}`,
    ``,
    `# フィールド周辺の HTML (抜粋)`,
    ctx.nearbyHtml || '',
    ``,
    `# ページ本文 (抜粋)`,
    ctx.pageText || '',
  ]
  if (scripts.external?.length || scripts.inline?.length) {
    parts.push(
      ``,
      `# ページ内スクリプト (計 ${scripts.totalCount ?? 0} 件)`,
      ...(scripts.external || []).map((s) => `- 外部: ${s}`),
      ...(scripts.inline || []).map((s) => `- インライン抜粋: ${s}`),
    )
  }
  parts.push(``, `# ユーザーが入力中のテキスト`, String(payload.textBefore || ''))
  return parts.join('\n')
}

const SYSTEM_PROMPT = [
  'あなたはテキスト入力の補完エンジンです。',
  'ユーザーが入力中のテキストの続きだけを出力してください。',
  '説明・引用符・前置きは一切不要です。入力済みのテキストを繰り返さないでください。',
  '続きは短く、多くても 1〜2 文にしてください。',
].join('\n')

async function completeWithLlm(payload) {
  const res = await fetch(config.endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: config.model,
      max_tokens: config.maxTokens,
      temperature: 0.2,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: buildPrompt(payload) },
      ],
    }),
  })
  if (!res.ok) {
    throw new Error(`LLM endpoint error: ${res.status} ${res.statusText}`)
  }
  const data = await res.json()
  const text = data?.choices?.[0]?.message?.content ?? ''
  // 1MB 制限と表示の都合上、短く切り詰める
  return String(text).replace(/^\s+/, ' ').slice(0, 500)
}
