import { ChatClientSettings } from 'foundry-local-sdk'

import type { FoundryService } from '@main/foundry/service'
import type { SettingsService } from '@main/settings/service'
import type {
  InlineCompletionRequest,
  InlineCompletionResponse,
} from '@shared/contracts/inline-completion'
import { inlineCompletionErrorCodes } from '@shared/contracts/inline-completion'
import { defaultInferenceParameters } from '@shared/contracts/settings'

import { buildSystemPrompt, buildUserPrompt } from './prompt'

/** 補完候補は長くても数十トークンで足りるので、保存済みの maxTokens をそのまま使わず上限を掛ける。 */
const MAX_COMPLETION_TOKENS = 64
const MAX_COMPLETION_CHARS = 500

export class InlineCompletionError extends Error {
  constructor(
    message: string,
    readonly code: number,
  ) {
    super(message)
    this.name = 'InlineCompletionError'
  }
}

/**
 * ロード済みモデルで入力途中のテキストの続きを生成する。
 *
 * ローカルモデルは同時に 1 件しか処理できないため、生成中の要求が来たら `busy` を返す。
 * 待たせても、返した頃には入力が進んで候補が無効になっているだけなので待たせない。
 */
export class InlineCompletionService {
  private generating = false

  constructor(
    private readonly foundry: FoundryService,
    private readonly settings: SettingsService,
  ) {}

  async complete(
    request: InlineCompletionRequest,
    isCancelled: () => boolean,
  ): Promise<InlineCompletionResponse> {
    const snapshot = this.settings.getSnapshot()
    if (!snapshot.assistant.enabled || !snapshot.assistant.features.autocomplete) {
      throw new InlineCompletionError(
        'Text completion is disabled in the assistant settings.',
        inlineCompletionErrorCodes.featureDisabled,
      )
    }
    if (!request.text.before.trim()) {
      return { candidates: [], model: null, truncated: false }
    }
    if (this.generating) {
      throw new InlineCompletionError(
        'The model is busy with another completion.',
        inlineCompletionErrorCodes.busy,
      )
    }

    const session = this.foundry.createChatSession()
    if (!session) {
      throw new InlineCompletionError(
        'No model is loaded.',
        inlineCompletionErrorCodes.modelNotLoaded,
      )
    }

    const parameters =
      snapshot.models.inferenceParameters[session.target.modelId]?.[session.target.variantId] ??
      defaultInferenceParameters

    const settings = new ChatClientSettings()
    settings.temperature = parameters.temperature
    settings.topP = parameters.topP
    settings.topK = parameters.topK
    settings.frequencyPenalty = parameters.frequencyPenalty
    settings.presencePenalty = parameters.presencePenalty
    settings.maxTokens = Math.min(parameters.maxTokens, MAX_COMPLETION_TOKENS)
    if (request.maxCandidates > 1) {
      // n をサポートしないモデルもあるため、複数要求されたときだけ指定する。
      settings.n = request.maxCandidates
    }
    session.client.settings = settings

    this.generating = true
    let completion: unknown
    try {
      // completeChat は FFI 呼び出しで、開始後は中断できない。キャンセルされた場合は
      // 生成が終わるのを待ってから結果を捨てる。
      completion = await session.client.completeChat([
        { role: 'system', content: buildSystemPrompt(snapshot.profile) },
        { role: 'user', content: buildUserPrompt(request) },
      ])
    } finally {
      this.generating = false
    }

    if (isCancelled()) {
      return { candidates: [], model: session.target, truncated: false }
    }

    const choices: unknown[] = Array.isArray((completion as { choices?: unknown[] })?.choices)
      ? ((completion as { choices: unknown[] }).choices ?? [])
      : []

    const candidates = choices
      .map((choice) => (choice as { message?: { content?: unknown } })?.message?.content)
      .map((content) => normalizeCandidate(content))
      .filter((text) => text.length > 0)
      .slice(0, request.maxCandidates)
      .map((text) => ({ text }))

    return {
      candidates,
      model: session.target,
      truncated: candidates.some((candidate) => candidate.text.length === MAX_COMPLETION_CHARS),
    }
  }
}

function normalizeCandidate(content: unknown): string {
  if (typeof content !== 'string') {
    return ''
  }
  // モデルは前置きの改行を付けがちなので先頭の空白は 1 個に潰す。末尾は候補の一部として残す。
  return content.replace(/^\s+/, ' ').slice(0, MAX_COMPLETION_CHARS)
}
