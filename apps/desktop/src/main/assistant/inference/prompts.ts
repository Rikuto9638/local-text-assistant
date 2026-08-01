import type { AssistantActionParameters } from '@shared/contracts/assistant-actions'
import type { AppLanguage, UserProfile } from '@shared/contracts/settings'
import type { AssistantAction } from '@shared/contracts/surface'
import type {
  ActionExecution,
  AssistantModelContext,
  CompletionExecution,
  LanguagePolicy,
  ModelTextTarget,
} from '../model'
import type { ChatMessage } from './generation'
import { estimateTokenCount, PromptBudgetExceededError } from './context'

export type PromptBudget = {
  contextWindowTokens: number
  outputTokens: number
  maxInputTokens: number
}

type PromptText = {
  actionSystem: string
  completionSystem: string
  completionSingleLine: string
  personalContext: string
  responseGuidelines: string
  userQuestion: string
  draftInstruction: string
  app: string
  field: string
  before: string
  after: string
  target: string
  typed: string
  earlierOmitted: string
  laterOmitted: string
  omittedMessage: string
  languageNames: Record<AppLanguage, string>
  languageTarget: (language: string) => string
  languageSource: (fallback: string) => string
  instructions: Record<AssistantAction, string>
  replacementOnly: string
  replacementContext: string
  replacementPunctuation: (punctuation: string) => string
  replaceInput: string
  insertionOnly: string
  insertionJoin: string
  insertionSuffix: string
  insertionFinalWord: (word: string) => string
  insertionWhitespace: string
  insertionNewLine: string
  insertionNewWord: string
  previewOnly: string
  markdownAllowed: string
  plainTextOnly: string
}

const promptText: Record<AppLanguage, PromptText> = {
  en: {
    actionSystem:
      'You are a writing assistant that helps with text in other applications. Output only the resulting text, with no preamble, closing remarks, explanation, quotation marks, or code fences.',
    completionSystem:
      'You are an autocomplete assistant. Output only the text that continues from the caret. Do not repeat the text that is already typed, and do not add a preamble or quotation marks. Keep it to one or two sentences at most.',
    completionSingleLine: 'The field holds a single line. Do not include line breaks.',
    personalContext: '[About the user]',
    responseGuidelines: '[Writing guidelines]',
    userQuestion: '[User question]',
    draftInstruction: '[Draft instruction]',
    app: '[Application]',
    field: '[Field]',
    before: '[Preceding context]',
    after: '[Following context]',
    target: '[Target text]',
    typed: '[Text typed so far]',
    earlierOmitted: '[Earlier context omitted]',
    laterOmitted: '[Later context omitted]',
    omittedMessage: 'Additional text beyond this boundary was omitted.',
    languageNames: { en: 'English', ja: 'Japanese' },
    languageTarget: (language) => `Output language: ${language}.`,
    languageSource: (fallback) =>
      `Output language: Use the source text language. If it cannot be determined, use ${fallback}.`,
    instructions: {
      polish:
        'Fix typos and awkward phrasing in the following text and make it easier to read without changing its meaning.',
      translate: 'Translate the following text.',
      shorten: 'Make the following text shorter while keeping its key points.',
      expand: 'Expand the following text with more useful detail while preserving its intent.',
      explain: 'Explain the following text clearly.',
      summarize: 'Summarize the key points of the following text concisely.',
      ask: 'Answer the following user question using the provided text.',
      draft:
        'Write the text requested for the following input field. Write the content itself, not a description of the field.',
      continue: 'Continue the following text. Write only the continuation.',
    },
    replacementOnly:
      'Return only the replacement for the selected text. The application preserves the text before and after it.',
    replacementContext: 'Do not return the complete surrounding sentence.',
    replacementPunctuation: (punctuation) =>
      `The following text already begins with "${punctuation}". The replacement must not end with that punctuation.`,
    replaceInput: 'Return the complete new input text, without explaining the edit.',
    insertionOnly:
      'Return only new characters to insert at the caret. Never repeat existing text before or after the caret.',
    insertionJoin:
      'The application joins the text before the caret, your new text, and the text after the caret in that order.',
    insertionSuffix: 'Do not begin by copying any suffix of the text before the caret.',
    insertionFinalWord: (word) =>
      `The word "${word}" is already the final word before the caret. It must not be the first word of the new text.`,
    insertionWhitespace:
      'The text before the caret already ends with horizontal whitespace. Do not start with another space or tab.',
    insertionNewLine:
      'The text before the caret ends with a line break. Start with exactly the indentation required on the new line.',
    insertionNewWord:
      'The text before the caret does not end with whitespace. If the continuation starts a new word, include the required leading space.',
    previewOnly: 'Return only the requested response for display.',
    markdownAllowed: 'Human-readable Markdown is allowed when it improves the answer.',
    plainTextOnly: 'Return plain body text only, not JSON or Markdown formatting.',
  },
  ja: {
    actionSystem:
      'あなたは他のアプリケーションの文章作成を支援するアシスタントです。前置き、締めの言葉、説明、引用符、コードブロックを付けず、結果の本文だけを出力してください。',
    completionSystem:
      'あなたは入力中の文章を補完するアシスタントです。カーソル位置に続く文字列だけを出力してください。入力済みのテキストを繰り返さず、前置きや引用符も付けないでください。長くても 1〜2 文にしてください。',
    completionSingleLine: '入力欄は 1 行のみです。改行を含めないでください。',
    personalContext: '[利用者について]',
    responseGuidelines: '[文章の指針]',
    userQuestion: '[利用者の質問]',
    draftInstruction: '[作成指示]',
    app: '[アプリケーション]',
    field: '[入力欄]',
    before: '[前の文脈]',
    after: '[後の文脈]',
    target: '[対象のテキスト]',
    typed: '[入力済みのテキスト]',
    earlierOmitted: '[前の文脈は省略]',
    laterOmitted: '[後の文脈は省略]',
    omittedMessage: 'この境界より外側のテキストは省略されています。',
    languageNames: { en: '英語', ja: '日本語' },
    languageTarget: (language) => `出力言語: ${language}。`,
    languageSource: (fallback) =>
      `出力言語: 元のテキストと同じ言語。判定できない場合は${fallback}を使用してください。`,
    instructions: {
      polish: '次のテキストを、意味を変えずに誤字や不自然な表現を直して読みやすく整えてください。',
      translate: '次のテキストを翻訳してください。',
      shorten: '次のテキストを、要点を保ったまま短くしてください。',
      expand: '次のテキストの意図を保ちながら、有用な情報を補って詳しくしてください。',
      explain: '次のテキストの内容をわかりやすく説明してください。',
      summarize: '次のテキストの要点を簡潔にまとめてください。',
      ask: '次の利用者の質問に、提示されたテキストを使って答えてください。',
      draft:
        '次の入力欄に、指示された文章を作成してください。入力欄の説明ではなく、入力する内容そのものを書いてください。',
      continue: '次のテキストの続きを書いてください。続きの部分だけを書いてください。',
    },
    replacementOnly:
      '選択されたテキストの置換部分だけを返してください。前後のテキストはアプリケーションが保持します。',
    replacementContext: '前後を含む文全体を返さないでください。',
    replacementPunctuation: (punctuation) =>
      `後のテキストはすでに「${punctuation}」で始まっています。置換部分を同じ句読点で終えないでください。`,
    replaceInput: '編集後の入力内容全体だけを返し、編集内容を説明しないでください。',
    insertionOnly:
      'カーソル位置に挿入する新しい文字だけを返してください。カーソル前後の既存テキストを繰り返さないでください。',
    insertionJoin:
      'アプリケーションは、カーソル前のテキスト、新しいテキスト、カーソル後のテキストの順に結合します。',
    insertionSuffix: 'カーソル前のテキストの末尾をコピーして書き始めないでください。',
    insertionFinalWord: (word) =>
      `「${word}」はカーソル前の最後の単語です。新しいテキストの最初の単語にしないでください。`,
    insertionWhitespace:
      'カーソル前のテキストはすでに空白で終わっています。空白やタブを重ねて開始しないでください。',
    insertionNewLine:
      'カーソル前のテキストは改行で終わっています。新しい行に必要なインデントだけで開始してください。',
    insertionNewWord:
      'カーソル前のテキストは空白で終わっていません。新しい単語から続ける場合は、必要な先頭の空白を含めてください。',
    previewOnly: '表示する回答だけを返してください。',
    markdownAllowed: '読みやすくなる場合は Markdown を使用できます。',
    plainTextOnly: 'JSON や Markdown ではなく、本文のプレーンテキストだけを返してください。',
  },
}

const hiraganaCharacter = /\p{Script=Hiragana}/u
const japaneseCharacters = /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/gu
const latinWords = /\p{Script=Latin}+/gu

function sourcePromptLanguage(content: string, fallback: AppLanguage): AppLanguage {
  if (hiraganaCharacter.test(content)) {
    return 'ja'
  }
  const japanese = content.match(japaneseCharacters)?.length ?? 0
  const latin = content.match(latinWords)?.length ?? 0
  if (japanese === 0 && latin === 0) {
    return fallback
  }
  return japanese > latin ? 'ja' : 'en'
}

function promptLanguage(policy: LanguagePolicy, source: string): AppLanguage {
  if (policy.mode === 'app') {
    return policy.appLanguage
  }
  if (policy.mode === 'target') {
    return policy.targetLanguage === 'ja' ? 'ja' : 'en'
  }
  return sourcePromptLanguage(source, policy.appLanguage)
}

function languageRule(policy: LanguagePolicy, text: PromptText): string {
  if (policy.mode === 'target') {
    const targetLanguage =
      policy.targetLanguage === 'en' || policy.targetLanguage === 'ja'
        ? text.languageNames[policy.targetLanguage]
        : policy.targetLanguage
    return text.languageTarget(targetLanguage)
  }
  if (policy.mode === 'app') {
    return text.languageTarget(text.languageNames[policy.appLanguage])
  }
  return text.languageSource(text.languageNames[policy.appLanguage])
}

function parameterSections(parameters: AssistantActionParameters, text: PromptText): string[] {
  if (parameters.kind === 'ask') {
    return [`${text.userQuestion}\n${parameters.question}`]
  }
  if (parameters.kind === 'draft') {
    return [`${text.draftInstruction}\n${parameters.instruction}`]
  }
  return []
}

function buildSystemPrompt(profile: UserProfile, rules: string[], text: PromptText): string {
  const sections: string[] = []
  if (profile.personalContext.length > 0) {
    sections.push(`${text.personalContext}\n${profile.personalContext}`)
  }
  if (profile.responseGuidelines.length > 0) {
    sections.push(`${text.responseGuidelines}\n${profile.responseGuidelines}`)
  }
  sections.push(rules.join('\n'))
  return sections.join('\n\n')
}

function operationRules(target: ModelTextTarget, text: PromptText): string[] {
  if (target.operation === 'replaceSelection') {
    const followingPunctuation = target.after.match(/^[.,!?;:。！？，、；：]/u)?.[0] ?? null
    return [
      text.replacementOnly,
      text.replacementContext,
      followingPunctuation ? text.replacementPunctuation(followingPunctuation) : null,
    ].filter((rule): rule is string => rule !== null)
  }
  if (target.operation === 'replaceInput') {
    return [text.replaceInput]
  }
  if (target.operation === 'insertAtCaret') {
    const finalWord = target.before.match(/[\p{L}\p{N}_]+$/u)?.[0] ?? null
    const joinRule = /[ \t]$/.test(target.before)
      ? text.insertionWhitespace
      : /(?:\r\n|\n)$/.test(target.before)
        ? text.insertionNewLine
        : text.insertionNewWord
    return [
      text.insertionOnly,
      text.insertionJoin,
      text.insertionSuffix,
      finalWord ? text.insertionFinalWord(finalWord) : null,
      joinRule,
    ].filter((rule): rule is string => rule !== null)
  }
  return [text.previewOnly]
}

function outputRules(action: AssistantAction, target: ModelTextTarget, text: PromptText): string[] {
  const reading = action === 'explain' || action === 'summarize' || action === 'ask'
  return [...operationRules(target, text), reading ? text.markdownAllowed : text.plainTextOnly]
}

function truncatedBoundary(label: string, truncated: boolean, text: PromptText): string | null {
  return truncated ? `${label}\n${text.omittedMessage}` : null
}

function targetSections(target: ModelTextTarget, text: PromptText): string[] {
  if (target.operation === 'replaceSelection') {
    return [
      target.before.length > 0 ? `${text.before}\n${target.before}` : null,
      truncatedBoundary(text.earlierOmitted, target.beforeTruncated, text),
      target.after.length > 0 ? `${text.after}\n${target.after}` : null,
      truncatedBoundary(text.laterOmitted, target.afterTruncated, text),
      `${text.target}\n${target.text}`,
    ].filter((section): section is string => section !== null)
  }
  if (target.operation === 'insertAtCaret') {
    return [
      `${text.typed}\n${target.before}`,
      truncatedBoundary(text.earlierOmitted, target.beforeTruncated, text),
      target.after.length > 0 ? `${text.after}\n${target.after}` : null,
      truncatedBoundary(text.laterOmitted, target.afterTruncated, text),
    ].filter((section): section is string => section !== null)
  }
  return [`${text.target}\n${target.text}`]
}

function applicationSections(context: AssistantModelContext, text: PromptText): string[] {
  if (context.kind === 'native-application') {
    return [
      context.application.name ? `${text.app} ${context.application.name}` : null,
      context.control.name ? `${text.field} ${context.control.name}` : null,
    ].filter((section): section is string => section !== null)
  }
  return [
    context.page.title ? `${text.app} ${context.page.title}` : null,
    `${text.field} ${context.interaction.geometry.focusedElement.tagName}`,
  ].filter((section): section is string => section !== null)
}

function usableInputTokens(budget: PromptBudget): number {
  if (
    !Number.isInteger(budget.contextWindowTokens) ||
    !Number.isInteger(budget.outputTokens) ||
    !Number.isInteger(budget.maxInputTokens) ||
    budget.contextWindowTokens <= 0 ||
    budget.outputTokens <= 0 ||
    budget.maxInputTokens <= 0 ||
    budget.outputTokens >= budget.contextWindowTokens
  ) {
    throw new Error('Prompt budget values must be positive integers and leave room for input.')
  }
  return Math.min(
    budget.maxInputTokens,
    Math.floor((budget.contextWindowTokens - budget.outputTokens) * 0.85),
  )
}

function assembleMessages(system: string, user: string, budget: PromptBudget): ChatMessage[] {
  const availableTokens = usableInputTokens(budget)
  const requiredTokens = estimateTokenCount(`${system}\n\n${user}`)
  if (requiredTokens > availableTokens) {
    throw new PromptBudgetExceededError(requiredTokens, availableTokens)
  }
  return [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ]
}

function promptSource(target: ModelTextTarget): string {
  return target.operation === 'insertAtCaret' ? target.before : target.text
}

export function buildActionMessages(
  execution: ActionExecution,
  budget: PromptBudget,
): ChatMessage[] {
  const text = promptText[promptLanguage(execution.language, promptSource(execution.target))]
  const system = buildSystemPrompt(
    execution.profile,
    [
      text.actionSystem,
      languageRule(execution.language, text),
      ...outputRules(execution.action, execution.target, text),
    ],
    text,
  )
  const userSections = [
    text.instructions[execution.action],
    ...parameterSections(execution.parameters, text),
    ...(execution.action === 'draft' ? applicationSections(execution.context, text) : []),
    ...targetSections(execution.target, text),
  ]
  return assembleMessages(system, userSections.join('\n\n'), budget)
}

function isSingleLine(context: AssistantModelContext): boolean {
  return context.kind === 'native-application'
    ? context.control.inputMode === 'singleLine'
    : context.interaction.editor?.kind === 'input'
}

export function buildCompletionMessages(
  execution: CompletionExecution,
  budget: PromptBudget,
): ChatMessage[] {
  const text = promptText[promptLanguage(execution.language, execution.target.before)]
  const system = buildSystemPrompt(
    execution.profile,
    [
      text.completionSystem,
      languageRule(execution.language, text),
      ...(isSingleLine(execution.context) ? [text.completionSingleLine] : []),
      ...operationRules(execution.target, text),
      text.plainTextOnly,
    ],
    text,
  )
  return assembleMessages(system, targetSections(execution.target, text).join('\n\n'), budget)
}
