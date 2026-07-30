import { z } from 'zod'

export const browserProviderHealthParamsSchema = z.strictObject({})

export const browserProviderHealthResultSchema = z.strictObject({
  status: z.literal('ok'),
  sessionId: z.string().uuid(),
})

export type BrowserProviderHealthParams = z.infer<typeof browserProviderHealthParamsSchema>
export type BrowserProviderHealthResult = z.infer<typeof browserProviderHealthResultSchema>
