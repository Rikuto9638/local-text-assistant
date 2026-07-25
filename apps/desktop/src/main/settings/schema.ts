import type { PersistedSettings } from '@shared/contracts/settings'
import { z } from 'zod'

const assistantSchema = z.strictObject({
  enabled: z.boolean(),
  features: z.strictObject({
    autocomplete: z.boolean(),
    selectedText: z.boolean(),
    clipboard: z.boolean(),
    formFilling: z.boolean(),
  }),
})

export const persistedSettingsSchema = z.strictObject({
  language: z.enum(['en', 'ja']),
  assistant: assistantSchema,
  models: z.strictObject({
    selectedModelId: z.string().min(1).nullable(),
    selectedVariantId: z.string().min(1).nullable(),
    hasAppliedSelection: z.boolean(),
    cacheDirectory: z.string().min(1).nullable().default(null),
  }),
}) satisfies z.ZodType<PersistedSettings>
