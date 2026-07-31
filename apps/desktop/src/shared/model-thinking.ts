export const thinkingValues = ['on', 'off', 'low', 'medium', 'high'] as const

export type ThinkingValue = (typeof thinkingValues)[number]

export type ModelThinkingCapability =
  | { type: 'toggle'; defaultValue: 'off' }
  | { type: 'effort'; defaultValue: 'medium'; values: readonly ['low', 'medium', 'high'] }

type ModelThinkingAdapter = {
  aliases: readonly string[]
  capability: ModelThinkingCapability
  instruction: (value: ThinkingValue) => string
}

const adapters: readonly ModelThinkingAdapter[] = [
  {
    aliases: ['qwen3-0.6b', 'qwen3-1.7b', 'qwen3-4b', 'qwen3-8b', 'qwen3-14b'],
    capability: { type: 'toggle', defaultValue: 'off' },
    instruction: (value) => (value === 'off' ? '/no_think' : '/think'),
  },
  {
    aliases: ['smollm3-3b'],
    capability: { type: 'toggle', defaultValue: 'off' },
    instruction: (value) => (value === 'off' ? '/no_think' : '/think'),
  },
  {
    aliases: ['gpt-oss-20b'],
    capability: { type: 'effort', defaultValue: 'medium', values: ['low', 'medium', 'high'] },
    instruction: (value) => `Reasoning: ${value === 'low' || value === 'high' ? value : 'medium'}`,
  },
]

const adaptersByAlias = new Map(
  adapters.flatMap((adapter) =>
    adapter.aliases.map((alias) => [alias.toLocaleLowerCase(), adapter] as const),
  ),
)

function findAdapter(modelId: string): ModelThinkingAdapter | null {
  return adaptersByAlias.get(modelId.toLocaleLowerCase()) ?? null
}

export function getModelThinkingCapability(modelId: string): ModelThinkingCapability | null {
  return findAdapter(modelId)?.capability ?? null
}

export function getModelThinkingInstruction(modelId: string, value: ThinkingValue): string | null {
  return findAdapter(modelId)?.instruction(value) ?? null
}

export function resolveThinkingValue(
  capability: ModelThinkingCapability,
  value: ThinkingValue,
): ThinkingValue {
  if (capability.type === 'toggle') {
    return value === 'on' || value === 'off' ? value : capability.defaultValue
  }
  return capability.values.includes(value as 'low' | 'medium' | 'high')
    ? value
    : capability.defaultValue
}
