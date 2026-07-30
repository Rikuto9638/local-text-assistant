import { z } from 'zod'

export const browserProviderHost = '127.0.0.1'
export const browserProviderPath = '/browser-provider'
export const browserProviderProductionPort = 43120
export const browserProviderDevelopmentPort = 43121

export const browserProviderPortSchema = z.number().int().min(1024).max(65535)

export function getDefaultBrowserProviderPort(development: boolean): number {
  return development ? browserProviderDevelopmentPort : browserProviderProductionPort
}

export function createBrowserProviderUrl(port: number): string {
  return `ws://${browserProviderHost}:${browserProviderPortSchema.parse(port)}${browserProviderPath}`
}
