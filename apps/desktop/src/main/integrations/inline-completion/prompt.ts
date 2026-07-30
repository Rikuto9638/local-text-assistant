import type { InlineCompletionRequest } from '@shared/contracts/inline-completion'
import type { UserProfile } from '@shared/contracts/settings'

/**
 * インライン補完のプロンプトはアプリが所有する。
 * クライアント (ブラウザ拡張機能など) は素材を渡すだけで、文面には関与しない。
 */

const SYSTEM_PROMPT = [
  'あなたはテキスト入力の補完エンジンです。',
  'ユーザーが入力中のテキストの続きだけを出力してください。',
  '説明・引用符・前置きは一切不要です。入力済みのテキストを繰り返さないでください。',
  '続きは短く、多くても 1〜2 文にしてください。',
  '入力欄の用途とページの文脈に合った、自然な続きを書いてください。',
].join('\n')

function section(title: string, body: string): string[] {
  const trimmed = body.trim()
  return trimmed ? [`# ${title}`, trimmed, ''] : []
}

export function buildSystemPrompt(profile: UserProfile): string {
  const parts = [SYSTEM_PROMPT]
  if (profile.personalContext.trim()) {
    parts.push('', '# ユーザーについて', profile.personalContext.trim())
  }
  if (profile.responseGuidelines.trim()) {
    parts.push('', '# 文章の方針', profile.responseGuidelines.trim())
  }
  return parts.join('\n')
}

export function buildUserPrompt(request: InlineCompletionRequest): string {
  const { context } = request
  const { field, scripts } = context

  const fieldDescription = [
    field.tag && `タグ: ${field.tag}`,
    field.type && `type: ${field.type}`,
    field.name && `name: ${field.name}`,
    field.label && `ラベル: ${field.label}`,
  ]
    .filter(Boolean)
    .join(' / ')

  const scriptLines = [
    ...scripts.external.map((source) => `- 外部: ${source}`),
    ...scripts.inline.map((source) => `- インライン抜粋: ${source}`),
  ]

  const parts = [
    ...section('ページ情報', [`URL: ${context.url}`, `タイトル: ${context.title}`].join('\n')),
    ...section('入力フィールド', fieldDescription),
    ...section('フィールド周辺の HTML (抜粋)', context.nearbyHtml),
    ...section('ページ本文 (抜粋)', context.pageText),
    ...section(
      `ページ内スクリプト (計 ${scripts.totalCount} 件)`,
      scriptLines.length > 0 ? scriptLines.join('\n') : '',
    ),
    '# ユーザーが入力中のテキスト',
    request.text.before,
  ]

  if (request.text.after.trim()) {
    parts.push('', '# キャレットより後ろのテキスト', request.text.after)
  }

  return parts.join('\n')
}
