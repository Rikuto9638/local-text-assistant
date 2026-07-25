import { ipcMain } from 'electron'
import { getInferenceService } from '@main/inference/instance'
import { ipcChannels } from '@shared/ipc/channels'
import { z } from 'zod'

const requestIdSchema = z.string().trim().min(1)
const textSchema = z.string().max(20_000)

const parametersSchema = z.strictObject({
  temperature: z.number().min(0).max(2),
  topP: z.number().min(0).max(1),
  maxTokens: z.number().int().min(1).max(4096),
})

const autocompleteRequestSchema = z.strictObject({
  requestId: requestIdSchema,
  textBefore: textSchema,
  textAfter: textSchema,
  parameters: parametersSchema,
})

const selectedTextActionRequestSchema = z
  .strictObject({
    requestId: requestIdSchema,
    action: z.enum(['makeShorter', 'makeLonger', 'toneCasual', 'toneProfessional', 'custom']),
    selectedText: textSchema.min(1),
    contextBefore: textSchema,
    contextAfter: textSchema,
    instruction: textSchema.nullable(),
    parameters: parametersSchema,
  })
  .superRefine((request, context) => {
    if (request.action === 'custom' && !request.instruction?.trim()) {
      context.addIssue({
        code: 'custom',
        path: ['instruction'],
        message: 'A non-empty instruction is required for a custom action.',
      })
    }
  })

const cancelRequestSchema = z.strictObject({
  requestId: requestIdSchema,
})

export function registerInferenceIpc(): void {
  const inferenceService = getInferenceService()

  ipcMain.handle(ipcChannels.inference.startAutocomplete, (_event, input: unknown) => {
    inferenceService.startAutocomplete(autocompleteRequestSchema.parse(input))
  })
  ipcMain.handle(ipcChannels.inference.startSelectedTextAction, (_event, input: unknown) => {
    inferenceService.startSelectedTextAction(selectedTextActionRequestSchema.parse(input))
  })
  ipcMain.handle(ipcChannels.inference.cancel, (_event, input: unknown) => {
    inferenceService.cancel(cancelRequestSchema.parse(input).requestId)
  })
}
