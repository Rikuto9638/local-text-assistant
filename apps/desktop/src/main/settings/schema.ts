import type { PersistedSettings } from '@shared/contracts/settings'
import { z } from 'zod'
import { createDefaultSettings } from './defaults'

const defaultSettings = createDefaultSettings()

const assistantFeaturesSchema = z
  .strictObject({
    autocomplete: z.boolean().default(defaultSettings.assistant.features.autocomplete),
    selectedText: z.boolean().default(defaultSettings.assistant.features.selectedText),
    clipboard: z.boolean().default(defaultSettings.assistant.features.clipboard),
    formFilling: z.boolean().default(defaultSettings.assistant.features.formFilling),
  })
  .default(() => ({ ...defaultSettings.assistant.features }))

const assistantSchema = z
  .strictObject({
    enabled: z.boolean().default(defaultSettings.assistant.enabled),
    features: assistantFeaturesSchema,
  })
  .default(() => ({
    ...defaultSettings.assistant,
    features: { ...defaultSettings.assistant.features },
  }))

const profileSchema = z
  .strictObject({
    personalContext: z.string().trim().default(defaultSettings.profile.personalContext),
    responseGuidelines: z.string().trim().default(defaultSettings.profile.responseGuidelines),
  })
  .default(() => ({ ...defaultSettings.profile }))

export const persistedSettingsSchema = z.strictObject({
  language: z.enum(['en', 'ja']).default(defaultSettings.language),
  profile: profileSchema,
  assistant: assistantSchema,
  models: z
    .strictObject({
      selectedModelId: z.string().min(1).nullable().default(defaultSettings.models.selectedModelId),
      selectedVariantId: z
        .string()
        .min(1)
        .nullable()
        .default(defaultSettings.models.selectedVariantId),
      hasAppliedSelection: z.boolean().default(defaultSettings.models.hasAppliedSelection),
      cacheDirectory: z.string().min(1).nullable().default(defaultSettings.models.cacheDirectory),
    })
    .default(() => ({ ...defaultSettings.models })),
}) satisfies z.ZodType<PersistedSettings>
