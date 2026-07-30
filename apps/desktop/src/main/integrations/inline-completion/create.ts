import type { FoundryService } from '@main/foundry/service'
import type { SettingsService } from '@main/settings/service'

import { createInlineCompletionServer, type InlineCompletionServer } from './server'
import { InlineCompletionService } from './service'

export function createInlineCompletion(
  foundry: FoundryService,
  settings: SettingsService,
): InlineCompletionServer {
  return createInlineCompletionServer(new InlineCompletionService(foundry, settings))
}

export type { InlineCompletionServer }
