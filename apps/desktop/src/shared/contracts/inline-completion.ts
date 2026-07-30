/**
 * ブラウザ拡張機能などの外部クライアントから届く「入力途中のテキストの続きを書いて」
 * というリクエストの契約。プロトコルの詳細は `edge-inline-completion/README.md` を参照。
 *
 * クライアントはプロンプトを組まない。ページから集めた素材をこの形で渡し、
 * プロンプト構築・モデル選択・推論パラメータはすべてアプリ側が決める。
 */

export type InlineCompletionField = {
  tag: string
  type: string
  name: string
  id: string
  label: string
}

export type InlineCompletionScripts = {
  totalCount: number
  external: string[]
  inline: string[]
}

export type InlineCompletionContext = {
  url: string
  title: string
  field: InlineCompletionField
  nearbyHtml: string
  pageText: string
  scripts: InlineCompletionScripts
}

export type InlineCompletionRequest = {
  source: string
  maxCandidates: number
  text: {
    before: string
    after: string
  }
  context: InlineCompletionContext
}

export type InlineCompletionCandidate = {
  text: string
}

export type InlineCompletionResponse = {
  candidates: InlineCompletionCandidate[]
  model: {
    modelId: string
    variantId: string
  } | null
  truncated: boolean
}

/**
 * アプリ固有の JSON-RPC エラーコード。
 * `-32768`〜`-32000` は JSON-RPC の予約帯なので `-31000` 番台を使う。
 * キャンセルのみ LSP と同じ `-32800` (vscode-jsonrpc の RequestCancelled)。
 */
export const inlineCompletionErrorCodes = {
  modelNotLoaded: -31001,
  featureDisabled: -31002,
  busy: -31003,
} as const

export type InlineCompletionErrorCode =
  (typeof inlineCompletionErrorCodes)[keyof typeof inlineCompletionErrorCodes]
