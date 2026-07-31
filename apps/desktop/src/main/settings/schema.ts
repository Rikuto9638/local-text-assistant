import {
  defaultInferenceParameters,
  shortcutIds,
  shortcutKeys,
  shortcutModifiers,
  type InferenceParameters,
  type KeyboardShortcut,
  type PersistedSettings,
} from '@shared/contracts/settings'
import { thinkingValues } from '@shared/model-thinking'
import { z } from 'zod'
import { createDefaultSettings } from './defaults'
import { isReservedActionShortcut, keyboardShortcutIdentity } from '@shared/keyboard-shortcuts'
import { browserProviderPortSchema } from '@local-text-assistant/protocols/providers/browser'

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
    autocomplete: z
      .strictObject({
        delayMs: z
          .number()
          .int()
          .positive()
          .default(defaultSettings.assistant.autocomplete.delayMs),
      })
      .default(() => ({ ...defaultSettings.assistant.autocomplete })),
    writing: z
      .strictObject({
        longTextWarningLimit: z
          .number()
          .int()
          .min(1)
          .max(1_000_000)
          .nullable()
          .default(defaultSettings.assistant.writing.longTextWarningLimit),
      })
      .default(() => ({ ...defaultSettings.assistant.writing })),
    contextCapture: z
      .strictObject({
        unlimited: z.boolean().default(defaultSettings.assistant.contextCapture.unlimited),
        selectedTextLimit: z
          .number()
          .int()
          .min(1)
          .max(262144)
          .default(defaultSettings.assistant.contextCapture.selectedTextLimit),
        inputTextLimit: z
          .number()
          .int()
          .min(1)
          .max(262144)
          .default(defaultSettings.assistant.contextCapture.inputTextLimit),
        surroundingTextLimit: z
          .number()
          .int()
          .min(0)
          .max(65536)
          .default(defaultSettings.assistant.contextCapture.surroundingTextLimit),
        documentTextLimit: z
          .number()
          .int()
          .min(0)
          .max(262144)
          .default(defaultSettings.assistant.contextCapture.documentTextLimit),
        accessibilityTreeNodeLimit: z
          .number()
          .int()
          .min(0)
          .max(4096)
          .default(defaultSettings.assistant.contextCapture.accessibilityTreeNodeLimit),
        accessibilityTreeDepthLimit: z
          .number()
          .int()
          .min(0)
          .max(64)
          .default(defaultSettings.assistant.contextCapture.accessibilityTreeDepthLimit),
        accessibilityTreeTextLimit: z
          .number()
          .int()
          .min(0)
          .max(262144)
          .default(defaultSettings.assistant.contextCapture.accessibilityTreeTextLimit),
        browserPageSizeLimitMiB: z
          .number()
          .int()
          .min(1)
          .max(512)
          .default(defaultSettings.assistant.contextCapture.browserPageSizeLimitMiB),
        browserPageNodeLimit: z
          .number()
          .int()
          .min(1000)
          .max(1_000_000)
          .default(defaultSettings.assistant.contextCapture.browserPageNodeLimit),
      })
      .default(() => ({ ...defaultSettings.assistant.contextCapture })),
  })
  .default(() => ({
    ...defaultSettings.assistant,
    features: { ...defaultSettings.assistant.features },
    autocomplete: { ...defaultSettings.assistant.autocomplete },
    writing: { ...defaultSettings.assistant.writing },
    contextCapture: { ...defaultSettings.assistant.contextCapture },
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
    .max(shortcutModifiers.length)
    .refine((modifiers) => new Set(modifiers).size === modifiers.length, {
      message: 'Shortcut modifiers must not contain duplicates.',
    }),
  key: z.enum(shortcutKeys),
}) satisfies z.ZodType<KeyboardShortcut>

export const activationKeyboardShortcutSchema = keyboardShortcutSchema.refine(
  (shortcut) => shortcut.modifiers.length > 0,
  { message: 'The assistant activation shortcut must include a modifier.' },
)

export const actionKeyboardShortcutSchema = keyboardShortcutSchema.refine(
  (shortcut) => !isReservedActionShortcut(shortcut),
  { message: 'This shortcut is reserved for action menu navigation.' },
)

function defaultShortcut(shortcutId: (typeof shortcutIds)[number]): KeyboardShortcut {
  const shortcut = defaultSettings.shortcuts[shortcutId]
  return {
    ...shortcut,
    modifiers: [...shortcut.modifiers],
  }
}

const shortcutsSchema = z
  .object({
    'assistant.activate': activationKeyboardShortcutSchema.default(() =>
      defaultShortcut('assistant.activate'),
    ),
    'assistant.action.polish': actionKeyboardShortcutSchema.default(() =>
      defaultShortcut('assistant.action.polish'),
    ),
    'assistant.action.translate': actionKeyboardShortcutSchema.default(() =>
      defaultShortcut('assistant.action.translate'),
    ),
    'assistant.action.shorten': actionKeyboardShortcutSchema.default(() =>
      defaultShortcut('assistant.action.shorten'),
    ),
    'assistant.action.expand': actionKeyboardShortcutSchema.default(() =>
      defaultShortcut('assistant.action.expand'),
    ),
    'assistant.action.explain': actionKeyboardShortcutSchema.default(() =>
      defaultShortcut('assistant.action.explain'),
    ),
    'assistant.action.summarize': actionKeyboardShortcutSchema.default(() =>
      defaultShortcut('assistant.action.summarize'),
    ),
    'assistant.action.ask': actionKeyboardShortcutSchema.default(() =>
      defaultShortcut('assistant.action.ask'),
    ),
    'assistant.action.draft': actionKeyboardShortcutSchema.default(() =>
      defaultShortcut('assistant.action.draft'),
    ),
    'assistant.action.continue': actionKeyboardShortcutSchema.default(() =>
      defaultShortcut('assistant.action.continue'),
    ),
  })
  .strip()
  .superRefine((shortcuts, context) => {
    const shortcutByIdentity = new Map<string, string>()
    for (const [shortcutId, shortcut] of Object.entries(shortcuts)) {
      const identity = keyboardShortcutIdentity(shortcut)
      const conflictingId = shortcutByIdentity.get(identity)
      if (conflictingId) {
        context.addIssue({
          code: 'custom',
          path: [shortcutId],
          message: `Shortcut conflicts with ${conflictingId}.`,
        })
      } else {
        shortcutByIdentity.set(identity, shortcutId)
      }
    }
  })
  .default(() => ({
    'assistant.activate': defaultShortcut('assistant.activate'),
    'assistant.action.polish': defaultShortcut('assistant.action.polish'),
    'assistant.action.translate': defaultShortcut('assistant.action.translate'),
    'assistant.action.shorten': defaultShortcut('assistant.action.shorten'),
    'assistant.action.expand': defaultShortcut('assistant.action.expand'),
    'assistant.action.explain': defaultShortcut('assistant.action.explain'),
    'assistant.action.summarize': defaultShortcut('assistant.action.summarize'),
    'assistant.action.ask': defaultShortcut('assistant.action.ask'),
    'assistant.action.draft': defaultShortcut('assistant.action.draft'),
    'assistant.action.continue': defaultShortcut('assistant.action.continue'),
  }))

const inferenceParametersShape = {
  temperature: z.number().min(0).max(2),
  topP: z.number().min(0).max(1),
  maxInputTokens: z.number().int().min(1).max(262144),
  maxTokens: z.number().int().min(1).max(4096),
  topK: z.number().int().positive(),
  frequencyPenalty: z.number().min(-2).max(2),
  presencePenalty: z.number().min(-2).max(2),
  thinking: z.enum(thinkingValues),
} satisfies z.ZodRawShape

export const inferenceParametersSchema = z.strictObject(
  inferenceParametersShape,
) satisfies z.ZodType<InferenceParameters>

export const inferenceParametersPatchSchema = inferenceParametersSchema
  .partial()
  .refine((parameters) => Object.keys(parameters).length > 0, {
    message: 'At least one inference parameter must be provided.',
  })

const storedInferenceParametersSchema = z.object({
  temperature: inferenceParametersShape.temperature.default(defaultInferenceParameters.temperature),
  topP: inferenceParametersShape.topP.default(defaultInferenceParameters.topP),
  maxInputTokens: inferenceParametersShape.maxInputTokens.default(
    defaultInferenceParameters.maxInputTokens,
  ),
  maxTokens: inferenceParametersShape.maxTokens.default(defaultInferenceParameters.maxTokens),
  topK: inferenceParametersShape.topK.default(defaultInferenceParameters.topK),
  frequencyPenalty: inferenceParametersShape.frequencyPenalty.default(
    defaultInferenceParameters.frequencyPenalty,
  ),
  presencePenalty: inferenceParametersShape.presencePenalty.default(
    defaultInferenceParameters.presencePenalty,
  ),
  thinking: z
    .preprocess(
      (value) => (typeof value === 'boolean' ? (value ? 'on' : 'off') : value),
      inferenceParametersShape.thinking,
    )
    .default(defaultInferenceParameters.thinking),
}) satisfies z.ZodType<InferenceParameters>

export const persistedSettingsSchema = z.strictObject({
  language: z.enum(['en', 'ja']).default(defaultSettings.language),
  ui: uiSchema,
  browserExtension: z
    .strictObject({
      port: browserProviderPortSchema.nullable().default(defaultSettings.browserExtension.port),
    })
    .default(() => ({ ...defaultSettings.browserExtension })),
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
