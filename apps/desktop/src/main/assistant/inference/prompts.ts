import type { ActionContentCapture, EditableContextCapture } from '@shared/contracts/context'
import type { AppLanguage, UserProfile } from '@shared/contracts/settings'
import type { AssistantAction } from '@shared/contracts/surface'

import type { ChatMessage } from './ports'

export type ActionAppContext = {
  appName: string
  fieldName: string
}

type PromptText = {
  actionSystem: string
  completionSystem: string
  completionSingleLine: string
  personalContext: string
  responseGuidelines: string
  app: string
  field: string
  before: string
  after: string
  target: string
  typed: string
  instructions: Record<AssistantAction, string>
}

const promptText: Record<AppLanguage, PromptText> = {
  ja: {
    actionSystem:
      'あなたは Windows 上で他のアプリケーションの文章作成を支援するアシスタントです。前置き、締めの言葉、説明、引用符、コードブロックを付けず、結果の本文だけを出力してください。',
    completionSystem:
      'あなたは入力中の文章を補完するアシスタントです。カーソル位置に続く文字列だけを日本語で出力してください。入力済みのテキストを繰り返さず、前置きや引用符も付けないでください。長くても 1〜2 文にしてください。',
    completionSingleLine: '入力欄は 1 行のみです。改行を含めないでください。',
    personalContext: '[利用者について]',
    responseGuidelines: '[文章の指針]',
    app: '[アプリケーション]',
    field: '[入力欄]',
    before: '[前の文脈]',
    after: '[後の文脈]',
    target: '[対象のテキスト]',
    typed: '[入力済みのテキスト]',
    instructions: {
      polish:
        '次のテキストを、意味を変えずに誤字や不自然な表現を直して読みやすく整えてください。日本語で書いてください。',
      // Both directions are spelled out so a misjudged language cannot reverse the translation.
      translate:
        '次のテキストを翻訳してください。日本語なら英語へ、英語なら日本語へ訳してください。',
      shorten: '次のテキストを、要点を保ったまま日本語で短くしてください。',
      expand: '次のテキストに情報を補って、より詳しい文章を日本語で書いてください。',
      explain: '次のテキストの内容を、日本語でわかりやすく説明してください。',
      summarize: '次のテキストの要点を、日本語で簡潔にまとめてください。',
      ask: '次のテキストを質問とみなして、日本語で答えてください。',
      draft:
        '次の入力欄に実際に入力する文章を、日本語で新しく書いてください。入力欄の説明ではなく、入力する中身そのものを書いてください。',
      continue: '次のテキストの続きを日本語で書いてください。続きの部分だけを書いてください。',
    },
  },
  en: {
    actionSystem:
      'You are a writing assistant that helps with text in other Windows applications. Output only the resulting text, with no preamble, closing remarks, explanation, quotation marks, or code fences.',
    completionSystem:
      'You are an autocomplete assistant. Output only the text that continues from the caret, in English. Do not repeat the text that is already typed, and do not add a preamble or quotation marks. Keep it to one or two sentences at most.',
    completionSingleLine: 'The field holds a single line. Do not include line breaks.',
    personalContext: '[About the user]',
    responseGuidelines: '[Writing guidelines]',
    app: '[Application]',
    field: '[Field]',
    before: '[Preceding context]',
    after: '[Following context]',
    target: '[Target text]',
    typed: '[Text typed so far]',
    instructions: {
      polish:
        'Fix typos and awkward phrasing in the following text and make it easier to read without changing its meaning. Write in English.',
      // Both directions are spelled out so a misjudged language cannot reverse the translation.
      translate:
        'Translate the following text: Japanese into English, and anything else into Japanese.',
      shorten: 'Make the following text shorter in English while keeping its key points.',
      expand: 'Expand the following text with more detail, in English.',
      explain: 'Explain the following text clearly in English.',
      summarize: 'Summarize the key points of the following text concisely in English.',
      ask: 'Treat the following text as a question and answer it in English.',
      draft:
        'Write the text to enter into the following input field, in English. Write the content itself, not a description of the field.',
      continue: 'Continue the following text in English. Write only the continuation.',
    },
  },
}

const hiraganaCharacter = /\p{Script=Hiragana}/u
const japaneseCharacters = /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/gu
const latinWords = /\p{Script=Latin}+/gu

/**
 * Picks the language to write the prompt in, which also names the language each instruction asks
 * for. Models answer in the language they are addressed in far more reliably than they follow an
 * instruction to switch, so this follows the text being worked on rather than the application
 * language: a Japanese form must not be answered in English just because the UI is English. The
 * application language only decides it when there is no text to go by.
 *
 * Hiragana carries the particles and inflections Japanese prose cannot do without, so its
 * presence decides. Failing that, Japanese characters are weighed against Latin *words*, since
 * each carries about one unit of meaning: that keeps "API接続失敗" Japanese without letting a
 * kanji name outvote the English sentence around it.
 *
 * Text mixing both scripts has no reliable answer without parsing it, and this deliberately does
 * not go further than the two rules above. An English sentence quoting hiragana reads as
 * Japanese, and a heading like "AWS S3 構成" reads as English. Both only change the language an
 * answer comes back in; translate names both directions itself so it cannot be reversed by this.
 */
function promptLanguage(content: string, appLanguage: AppLanguage): AppLanguage {
  if (hiraganaCharacter.test(content)) {
    return 'ja'
  }
  const japanese = content.match(japaneseCharacters)?.length ?? 0
  const latin = content.match(latinWords)?.length ?? 0
  if (japanese === 0 && latin === 0) {
    return appLanguage
  }
  return japanese > latin ? 'ja' : 'en'
}

/**
 * Qwen3 and models with the same switch reply with an empty `<think></think>` block instead of
 * reasoning when they read this at the very end of the latest user message. Anywhere else they
 * ignore it and open a `<think>` block they never close, so the position matters. Models without
 * the switch treat it as ordinary prompt text and are unaffected.
 */
const disableThinkingSwitch = '/no_think'

export function withThinkingDisabled(messages: ChatMessage[]): ChatMessage[] {
  const last = messages.at(-1)
  if (last?.role !== 'user') {
    return messages
  }
  return [
    ...messages.slice(0, -1),
    { ...last, content: `${last.content}\n${disableThinkingSwitch}` },
  ]
}

// The task rule goes last: with the profile last, small models tend to write the guideline itself
// into the answer (e.g. emitting "である調" as text).
function buildSystemPrompt(profile: UserProfile, rule: string, text: PromptText): string {
  const sections: string[] = []
  if (profile.personalContext) {
    sections.push(`${text.personalContext}\n${profile.personalContext}`)
  }
  if (profile.responseGuidelines) {
    sections.push(`${text.responseGuidelines}\n${profile.responseGuidelines}`)
  }
  sections.push(rule)
  return sections.join('\n\n')
}

/** The text whose language the answer should follow. */
function actionSubject(content: ActionContentCapture, appContext: ActionAppContext): string {
  if (content.kind === 'selection') {
    return content.selection.selectedText
  }
  if (content.kind === 'input') {
    return content.input.text
  }
  // A draft has no text yet, so its label is the only hint. The application name is left out:
  // "Google Chrome" says nothing about the language of a form written in Japanese.
  return appContext.fieldName
}

function actionContentSections(
  content: ActionContentCapture,
  appContext: ActionAppContext,
  text: PromptText,
): string[] {
  if (content.kind === 'selection') {
    const sections: string[] = []
    if (content.surroundingText.before) {
      sections.push(`${text.before}\n${content.surroundingText.before}`)
    }
    if (content.surroundingText.after) {
      sections.push(`${text.after}\n${content.surroundingText.after}`)
    }
    sections.push(`${text.target}\n${content.selection.selectedText}`)
    return sections
  }

  if (content.kind === 'input') {
    return [`${text.target}\n${content.input.text}`]
  }

  // A draft starts from an empty field, so the application is the only context there is. The other
  // actions leave it out because models answer about the field instead of the text they were given.
  const sections: string[] = []
  if (appContext.appName) {
    sections.push(`${text.app} ${appContext.appName}`)
  }
  if (appContext.fieldName) {
    sections.push(`${text.field} ${appContext.fieldName}`)
  }
  return sections
}

export function buildActionMessages(
  action: AssistantAction,
  content: ActionContentCapture,
  appContext: ActionAppContext,
  profile: UserProfile,
  language: AppLanguage,
): ChatMessage[] {
  const text = promptText[promptLanguage(actionSubject(content, appContext), language)]
  const sections = [text.instructions[action], ...actionContentSections(content, appContext, text)]

  return [
    { role: 'system', content: buildSystemPrompt(profile, text.actionSystem, text) },
    { role: 'user', content: sections.join('\n\n') },
  ]
}

export function buildCompletionMessages(
  context: EditableContextCapture,
  profile: UserProfile,
  language: AppLanguage,
): ChatMessage[] {
  const text = promptText[promptLanguage(context.input.before, language)]
  const rule =
    context.input.inputMode === 'singleLine'
      ? `${text.completionSystem}\n${text.completionSingleLine}`
      : text.completionSystem

  return [
    { role: 'system', content: buildSystemPrompt(profile, rule, text) },
    { role: 'user', content: `${text.typed}\n${context.input.before}` },
  ]
}
