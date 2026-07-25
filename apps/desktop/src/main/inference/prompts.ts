import type {
  AutocompleteRequest,
  SelectedTextActionRequest,
  SelectedTextActionKind,
} from '@shared/contracts/inference'

export type ChatMessage = {
  role: 'system' | 'user'
  content: string
}

const systemPrompt = [
  'Respond in the same language as the input text.',
  'Return only the requested result text.',
  'Do not add explanations, introductions, conclusions, code fences, or quotation marks around the result.',
].join(' ')

const selectedTextInstructions: Record<Exclude<SelectedTextActionKind, 'custom'>, string> = {
  makeShorter:
    'Rewrite the selected text to be concise while preserving its meaning. Aim for roughly half the original length.',
  makeLonger:
    'Expand the selected text with useful detail while preserving its meaning. Aim for roughly 1.5 to 2 times the original length.',
  toneCasual:
    'Rewrite the selected text in a natural, casual tone while preserving its meaning and approximate length.',
  toneProfessional:
    'Rewrite the selected text in a polished, professional tone while preserving its meaning and approximate length.',
}

export function buildAutocompleteMessages(request: AutocompleteRequest): ChatMessage[] {
  const textAfterInstruction = request.textAfter
    ? 'Make the continuation connect naturally to the text after the cursor.'
    : 'There is no text after the cursor.'

  return [
    {
      role: 'system',
      content: systemPrompt,
    },
    {
      role: 'user',
      content: [
        'Generate only a natural continuation to insert at the cursor after TEXT BEFORE.',
        'Do not repeat any part of TEXT BEFORE.',
        textAfterInstruction,
        'Keep the continuation to about one or two sentences.',
        'If TEXT BEFORE does not end with whitespace, include any leading whitespace needed for a natural continuation.',
        '',
        'TEXT BEFORE:',
        request.textBefore,
        '',
        'TEXT AFTER:',
        request.textAfter,
      ].join('\n'),
    },
  ]
}

export function buildSelectedTextActionMessages(request: SelectedTextActionRequest): ChatMessage[] {
  const actionInstruction =
    request.action === 'custom'
      ? `Follow this user instruction when rewriting the selected text: ${request.instruction ?? ''}`
      : selectedTextInstructions[request.action]

  return [
    {
      role: 'system',
      content: systemPrompt,
    },
    {
      role: 'user',
      content: [
        actionInstruction,
        'Rewrite only SELECTED TEXT.',
        'CONTEXT BEFORE and CONTEXT AFTER are reference context only and must not be rewritten or included in the result.',
        '',
        'CONTEXT BEFORE:',
        request.contextBefore,
        '',
        'SELECTED TEXT:',
        request.selectedText,
        '',
        'CONTEXT AFTER:',
        request.contextAfter,
      ].join('\n'),
    },
  ]
}
