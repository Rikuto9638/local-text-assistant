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
  schemaVersion: z.literal(3),
  language: z.enum(['en', 'ja']),
  assistant: assistantSchema,
  models: z.strictObject({
    selectedModelId: z.string().min(1).nullable(),
    selectedVariantId: z.string().min(1).nullable(),
    hasAppliedSelection: z.boolean(),
  }),
}) satisfies z.ZodType<PersistedSettings>

export const previousPersistedSettingsSchema = z.strictObject({
  schemaVersion: z.literal(2),
  language: z.enum(['en', 'ja']),
  assistant: assistantSchema,
  models: z.strictObject({
    selectedModelId: z.string().min(1).nullable(),
    selectedVariantId: z.string().min(1).nullable(),
    hasAppliedSelection: z.boolean(),
    storageDirectory: z.string().min(1),
  }),
})

export const legacyPersistedSettingsSchema = z.strictObject({
  schemaVersion: z.literal(1),
  language: z.enum(['en', 'ja']),
  assistant: assistantSchema,
  models: z.strictObject({
    selectedModelId: z.string().min(1).nullable(),
    selectedVariantId: z.string().min(1).nullable(),
    storageDirectory: z.string().min(1),
  }),
})

export type LegacyPersistedSettings = z.infer<typeof legacyPersistedSettingsSchema>
export type PreviousPersistedSettings = z.infer<typeof previousPersistedSettingsSchema>
