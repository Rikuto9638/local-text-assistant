// `openai` モード専用のプロンプト整形。
//
// `app` モードではプロンプトを組まない。ページから集めた素材を構造化したまま
// アプリへ渡し、プロンプト構築はアプリ側 (プロフィール設定などを持つ側) が行う。

'use strict'

const SYSTEM_PROMPT = [
  'あなたはテキスト入力の補完エンジンです。',
  'ユーザーが入力中のテキストの続きだけを出力してください。',
  '説明・引用符・前置きは一切不要です。入力済みのテキストを繰り返さないでください。',
  '続きは短く、多くても 1〜2 文にしてください。',
].join('\n')

/** 拡張機能から届いたコンテキストを、1 本のユーザーメッセージへ平坦化する。 */
function buildUserPrompt(payload) {
  const context = payload.context || {}
  const field = context.field || {}
  const scripts = context.scripts || {}

  const parts = [
    `# ページ情報`,
    `URL: ${context.url || ''}`,
    `タイトル: ${context.title || ''}`,
    ``,
    `# 入力フィールド`,
    `タグ: ${field.tag || ''} / name: ${field.name || ''} / ラベル: ${field.label || ''}`,
    ``,
    `# フィールド周辺の HTML (抜粋)`,
    context.nearbyHtml || '',
    ``,
    `# ページ本文 (抜粋)`,
    context.pageText || '',
  ]

  if (scripts.external?.length || scripts.inline?.length) {
    parts.push(
      ``,
      `# ページ内スクリプト (計 ${scripts.totalCount ?? 0} 件)`,
      ...(scripts.external || []).map((source) => `- 外部: ${source}`),
      ...(scripts.inline || []).map((source) => `- インライン抜粋: ${source}`),
    )
  }

  parts.push(``, `# ユーザーが入力中のテキスト`, String(payload.textBefore || ''))
  return parts.join('\n')
}

module.exports = { SYSTEM_PROMPT, buildUserPrompt }
