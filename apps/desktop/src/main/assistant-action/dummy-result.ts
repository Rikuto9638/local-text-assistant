import type { ActionContentCapture } from '@shared/contracts/context'
import type { AppLanguage } from '@shared/contracts/settings'
import type { AssistantAction } from '@shared/contracts/surface'

export function createDummyActionResult(
  action: AssistantAction,
  content: ActionContentCapture,
  language: AppLanguage,
): string {
  if (action === 'draft') {
    return language === 'ja'
      ? 'これは下書きのダミーテキストです。ここに新しい文章が生成されます。'
      : 'This is dummy draft text. Newly generated writing will appear here.'
  }

  if (content.kind === 'selection') {
    return content.selection.selectedText
  }

  return content.kind === 'input' ? content.input.text : ''
}
