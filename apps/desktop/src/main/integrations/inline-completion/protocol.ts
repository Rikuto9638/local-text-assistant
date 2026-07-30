import { z } from 'zod'

/**
 * 外部プロセスから届く JSON をここで必ず検証する。
 * 長さ上限はクライアント側でも切り詰めているが、信用せずここでも上限を掛ける。
 * 欠けている項目は空値として扱い、リクエスト全体を落とさない。
 */

const MAX_TEXT_LENGTH = 32768
const MAX_HTML_LENGTH = 8192
const MAX_PAGE_TEXT_LENGTH = 8192
const MAX_SCRIPT_ENTRIES = 20

function text(maxLength: number, fallback = '') {
  return z
    .string()
    .transform((value) => value.slice(0, maxLength))
    .catch(fallback)
}

function textList(maxLength: number) {
  return z
    .array(text(maxLength))
    .transform((values) => values.slice(0, MAX_SCRIPT_ENTRIES))
    .catch([])
}

const fieldSchema = z
  .object({
    tag: text(64),
    type: text(64),
    name: text(256),
    id: text(256),
    label: text(256),
  })
  .catch({ tag: '', type: '', name: '', id: '', label: '' })

const scriptsSchema = z
  .object({
    totalCount: z.number().int().min(0).catch(0),
    external: textList(2048),
    inline: textList(512),
  })
  .catch({ totalCount: 0, external: [], inline: [] })

const contextSchema = z
  .object({
    url: text(2048),
    title: text(512),
    field: fieldSchema,
    nearbyHtml: text(MAX_HTML_LENGTH),
    pageText: text(MAX_PAGE_TEXT_LENGTH),
    scripts: scriptsSchema,
  })
  .catch({
    url: '',
    title: '',
    field: { tag: '', type: '', name: '', id: '', label: '' },
    nearbyHtml: '',
    pageText: '',
    scripts: { totalCount: 0, external: [], inline: [] },
  })

export const inlineCompletionRequestSchema = z.object({
  source: text(64, 'unknown'),
  maxCandidates: z.number().int().min(1).max(5).catch(1),
  text: z
    .object({
      before: text(MAX_TEXT_LENGTH),
      after: text(MAX_TEXT_LENGTH),
    })
    .catch({ before: '', after: '' }),
  context: contextSchema,
})

export const inlineCompletionMethods = {
  complete: 'completion.complete',
} as const
