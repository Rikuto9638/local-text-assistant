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

const appLanguageNames: Record<AppLanguage, string> = {
  en: 'English',
  ja: 'Japanese',
}

const actionSystem =
  'You are a writing assistant that helps with text in other applications. Output only the resulting text, with no preamble, closing remarks, explanation, quotation marks, or code fences.'

const completionSystem =
  'You are an autocomplete assistant. Output only the text that continues from the caret. Do not repeat the text that is already typed, and do not add a preamble or quotation marks. Keep it to one or two sentences at most.'

const actionTasks: Record<AssistantAction, string> = {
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
}

function languageRule(policy: LanguagePolicy): string {
  if (policy.mode === 'target') {
    return `Output language: ${policy.targetLanguage}.`
  }
  if (policy.mode === 'app') {
    return `Output language: ${appLanguageNames[policy.appLanguage]}.`
  }
  return `Output language: Use the source text language. If it cannot be determined, use ${appLanguageNames[policy.appLanguage]}.`
}

function parameterSections(parameters: AssistantActionParameters): string[] {
  if (parameters.kind === 'ask') {
    return [`[User question]\n${parameters.question}`]
  }
  if (parameters.kind === 'draft') {
    return [`[Draft instruction]\n${parameters.instruction}`]
  }
  return []
}

function buildSystemPrompt(profile: UserProfile, rules: string[]): string {
  const sections: string[] = []
  if (profile.personalContext.length > 0) {
    sections.push(`[About the user]\n${profile.personalContext}`)
  }
  if (profile.responseGuidelines.length > 0) {
    sections.push(`[Writing guidelines]\n${profile.responseGuidelines}`)
  }
  sections.push(rules.join('\n'))
  return sections.join('\n\n')
}

function operationRules(target: ModelTextTarget): string[] {
  if (target.operation === 'replaceSelection') {
    const followingPunctuation = target.after.match(/^[.,!?;:。！？，、；：]/u)?.[0] ?? null
    return [
      'Return only the replacement for the selected text. The application preserves the text before and after it.',
      'Do not return the complete surrounding sentence.',
      followingPunctuation
        ? `The following text already begins with "${followingPunctuation}". The replacement must not end with that punctuation.`
        : null,
    ].filter((rule): rule is string => rule !== null)
  }
  if (target.operation === 'replaceInput') {
    return ['Return the complete new input text, without explaining the edit.']
  }
  if (target.operation === 'insertAtCaret') {
    const finalWord = target.before.match(/[\p{L}\p{N}_]+$/u)?.[0] ?? null
    const joinRule = /[ \t]$/.test(target.before)
      ? 'The text before the caret already ends with horizontal whitespace. Do not start with another space or tab.'
      : /(?:\r\n|\n)$/.test(target.before)
        ? 'The text before the caret ends with a line break. Start with exactly the indentation required on the new line.'
        : 'The text before the caret does not end with whitespace. If the continuation starts a new word, include the required leading space.'
    return [
      'Return only new characters to insert at the caret. Never repeat existing text before or after the caret.',
      'The application joins the text before the caret, your new text, and the text after the caret in that order.',
      'Do not begin by copying any suffix of the text before the caret.',
      finalWord
        ? `The word "${finalWord}" is already the final word before the caret. It must not be the first word of the new text.`
        : null,
      joinRule,
    ].filter((rule): rule is string => rule !== null)
  }
  return ['Return only the requested response for display.']
}

function outputRules(action: AssistantAction, target: ModelTextTarget): string[] {
  const reading = action === 'explain' || action === 'summarize' || action === 'ask'
  return [
    ...operationRules(target),
    reading
      ? 'Human-readable Markdown is allowed when it improves the answer.'
      : 'Return plain body text only, not JSON or Markdown formatting.',
  ]
}

function truncatedBoundary(label: string, truncated: boolean): string | null {
  return truncated ? `[${label}]\nAdditional text beyond this boundary was omitted.` : null
}

function targetSections(target: ModelTextTarget): string[] {
  if (target.operation === 'replaceSelection') {
    return [
      target.before.length > 0 ? `[Preceding context]\n${target.before}` : null,
      truncatedBoundary('Earlier context omitted', target.beforeTruncated),
      target.after.length > 0 ? `[Following context]\n${target.after}` : null,
      truncatedBoundary('Later context omitted', target.afterTruncated),
      `[Target text]\n${target.text}`,
    ].filter((section): section is string => section !== null)
  }
  if (target.operation === 'insertAtCaret') {
    return [
      `[Text typed so far]\n${target.before}`,
      truncatedBoundary('Earlier context omitted', target.beforeTruncated),
      target.after.length > 0 ? `[Following context]\n${target.after}` : null,
      truncatedBoundary('Later context omitted', target.afterTruncated),
    ].filter((section): section is string => section !== null)
  }
  return [`[Target text]\n${target.text}`]
}

function applicationSections(context: AssistantModelContext): string[] {
  if (context.kind === 'native-application') {
    return [
      context.application.name ? `[Application] ${context.application.name}` : null,
      context.control.name ? `[Field] ${context.control.name}` : null,
    ].filter((section): section is string => section !== null)
  }
  return [
    context.page.title ? `[Application] ${context.page.title}` : null,
    `[Field] ${context.interaction.geometry.focusedElement.tagName}`,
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

export function buildActionMessages(
  execution: ActionExecution,
  budget: PromptBudget,
): ChatMessage[] {
  const system = buildSystemPrompt(execution.profile, [
    actionSystem,
    languageRule(execution.language),
    ...outputRules(execution.action, execution.target),
  ])
  const userSections = [
    actionTasks[execution.action],
    ...parameterSections(execution.parameters),
    ...(execution.action === 'draft' ? applicationSections(execution.context) : []),
    ...targetSections(execution.target),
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
  const system = buildSystemPrompt(execution.profile, [
    completionSystem,
    languageRule(execution.language),
    ...(isSingleLine(execution.context)
      ? ['The field holds a single line. Do not include line breaks.']
      : []),
    ...operationRules(execution.target),
    'Return plain body text only, not JSON or Markdown formatting.',
  ])
  return assembleMessages(system, targetSections(execution.target).join('\n\n'), budget)
}
