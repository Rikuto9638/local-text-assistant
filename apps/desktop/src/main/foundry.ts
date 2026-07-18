import { FoundryLocalManager, type IModel } from 'foundry-local-sdk'

const MODEL_ALIAS = 'phi-4-mini'
const MAX_PROMPT_LENGTH = 8_000

let modelPromise: Promise<IModel> | undefined

async function initializeModel(): Promise<IModel> {
  const manager = await FoundryLocalManager.createAsync({
    appName: 'local-text-assistant',
    logLevel: 'info',
  })

  // Foundry Local detects the hardware and installs/registers suitable EPs.
  await manager.downloadAndRegisterEps()

  const model = await manager.catalog.getModel(MODEL_ALIAS)
  await model.download()

  if (!(await model.isLoaded())) {
    await model.load()
  }

  return model
}

function getModel(): Promise<IModel> {
  modelPromise ??= initializeModel().catch((error) => {
    modelPromise = undefined
    throw error
  })

  return modelPromise
}

export async function infer(prompt: string): Promise<string> {
  const normalizedPrompt = prompt.trim()

  if (!normalizedPrompt) {
    throw new Error('プロンプトを入力してください。')
  }

  if (normalizedPrompt.length > MAX_PROMPT_LENGTH) {
    throw new Error(`プロンプトは ${MAX_PROMPT_LENGTH.toLocaleString()} 文字以内にしてください。`)
  }

  const model = await getModel()
  const chatClient = model.createChatClient()
  chatClient.settings.maxTokens = 512
  chatClient.settings.temperature = 0.7

  const completion = await chatClient.completeChat([
    { role: 'system', content: "You are a helpful assistant. Reply in the user's language." },
    { role: 'user', content: normalizedPrompt },
  ])
  const content = completion?.choices?.[0]?.message?.content

  if (typeof content !== 'string' || !content.trim()) {
    throw new Error('モデルから有効な応答を取得できませんでした。')
  }

  return content
}
