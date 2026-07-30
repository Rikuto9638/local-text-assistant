import {
  shortcutIds,
  shortcutKeys,
  shortcutModifiers,
  type InferenceParameters,
  type KeyboardShortcut,
  type PersistedSettings,
} from '@shared/contracts/settings'
import { z } from 'zod'
import { createDefaultSettings } from './defaults'

const defaultSettings = createDefaultSettings()

const uiSchema = z
  .strictObject({
    sidebarOpen: z.boolean().default(defaultSettings.ui.sidebarOpen),
  })
  .default(() => ({ ...defaultSettings.ui }))

const assistantFeaturesSchema = z
  .object({
    readingAssistance: z.boolean().default(defaultSettings.assistant.features.readingAssistance),
    writingAssistance: z.boolean().default(defaultSettings.assistant.features.writingAssistance),
    autocomplete: z.boolean().default(defaultSettings.assistant.features.autocomplete),
    clipboard: z.boolean().default(defaultSettings.assistant.features.clipboard),
    formFilling: z.boolean().default(defaultSettings.assistant.features.formFilling),
  })
  .strip()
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

export const shortcutIdSchema = z.enum(shortcutIds)

export const keyboardShortcutSchema = z.strictObject({
  modifiers: z
    .array(z.enum(shortcutModifiers))
    .min(1)
    .max(shortcutModifiers.length)
    .refine((modifiers) => new Set(modifiers).size === modifiers.length, {
      message: 'Shortcut modifiers must not contain duplicates.',
    }),
  key: z.enum(shortcutKeys),
}) satisfies z.ZodType<KeyboardShortcut>

const shortcutsSchema = z
  .object({
    'assistant.activate': keyboardShortcutSchema.default(() => ({
      ...defaultSettings.shortcuts['assistant.activate'],
      modifiers: [...defaultSettings.shortcuts['assistant.activate'].modifiers],
    })),
  })
  .strip()
  .default(() => ({
    'assistant.activate': {
      ...defaultSettings.shortcuts['assistant.activate'],
      modifiers: [...defaultSettings.shortcuts['assistant.activate'].modifiers],
    },
  }))

const inferenceParametersShape = {
  temperature: z.number().min(0).max(2),
  topP: z.number().min(0).max(1),
  maxTokens: z.number().int().min(1).max(4096),
  topK: z.number().int().positive(),
  frequencyPenalty: z.number().min(-2).max(2),
  presencePenalty: z.number().min(-2).max(2),
} satisfies z.ZodRawShape

export const inferenceParametersSchema = z.strictObject(
  inferenceParametersShape,
) satisfies z.ZodType<InferenceParameters>

export const inferenceParametersPatchSchema = inferenceParametersSchema
  .partial()
  .refine((parameters) => Object.keys(parameters).length > 0, {
    message: 'At least one inference parameter must be provided.',
  })

const storedInferenceParametersSchema = z.object(
  inferenceParametersShape,
) satisfies z.ZodType<InferenceParameters>

export const persistedSettingsSchema = z.strictObject({
  language: z.enum(['en', 'ja']).default(defaultSettings.language),
  ui: uiSchema,
  profile: profileSchema,
  assistant: assistantSchema,
  shortcuts: shortcutsSchema,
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
      inferenceParameters: z
        .record(z.string().min(1), z.record(z.string().min(1), storedInferenceParametersSchema))
        .default(() => ({})),
    })
    .default(() => ({ ...defaultSettings.models })),
}) satisfies z.ZodType<PersistedSettings>
