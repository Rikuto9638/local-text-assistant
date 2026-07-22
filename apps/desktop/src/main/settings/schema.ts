import type { PersistedSettings } from '@shared/contracts/settings'
import { z } from 'zod'

export const persistedSettingsSchema = z.strictObject({
  schemaVersion: z.literal(1),
  language: z.enum(['en', 'ja']),
  assistant: z.strictObject({
    enabled: z.boolean(),
    features: z.strictObject({
      autocomplete: z.boolean(),
      selectedText: z.boolean(),
      clipboard: z.boolean(),
      formFilling: z.boolean(),
    }),
  }),
  models: z.strictObject({
    selectedModelId: z.string().nullable(),
    selectedVariantId: z.string().nullable(),
    storageDirectory: z.string().min(1),
  }),
}) satisfies z.ZodType<PersistedSettings>
