import { spawnSync } from 'child_process'
import fs from 'fs'
import { createRequire } from 'module'
import path from 'path'
import { FoundryLocalManager, type IModel } from 'foundry-local-sdk'
import { getRuntimePaths } from './runtime-paths'

const MODEL_ALIAS = 'phi-4-mini'
const MAX_PROMPT_LENGTH = 8_000
const require = createRequire(import.meta.url)

let modelPromise: Promise<IModel> | undefined

function resolvePackageRoot(packageName: string): string {
  return path.dirname(require.resolve(`${packageName}/package.json`))
}

function getFoundryCorePath(): string {
  const sdkRoot = resolvePackageRoot('foundry-local-sdk')
  const platformKey = `${process.platform}-${process.arch}`
  return path.join(
    sdkRoot,
    'foundry-local-core',
    platformKey,
    'Microsoft.AI.Foundry.Local.Core.dll',
  )
}

function ensureFoundryLocalCore(): string {
  const corePath = getFoundryCorePath()

  if (fs.existsSync(corePath)) {
    return corePath
  }

  const installerPackage =
    process.platform === 'win32' && hasPackage('foundry-local-sdk-winml')
      ? 'foundry-local-sdk-winml'
      : 'foundry-local-sdk'
  const installerFile = path.join(
    resolvePackageRoot(installerPackage),
    'script',
    installerPackage === 'foundry-local-sdk-winml' ? 'install-winml.cjs' : 'install-standard.cjs',
  )
  const result = spawnSync(process.execPath, [installerFile], {
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: '1',
    },
    stdio: 'inherit',
  })

  if (result.status !== 0) {
    throw new Error('Foundry Local native libraries could not be installed automatically.')
  }

  if (!fs.existsSync(corePath)) {
    throw new Error('Foundry Local native libraries are still missing after installation.')
  }

  return corePath
}

function hasPackage(packageName: string): boolean {
  try {
    require.resolve(`${packageName}/package.json`)
    return true
  } catch {
    return false
  }
}

async function initializeModel(): Promise<IModel> {
  const libraryPath = ensureFoundryLocalCore()

  const manager = await FoundryLocalManager.createAsync({
    appName: 'local-text-assistant',
    logLevel: 'info',
    libraryPath,
    modelCacheDir: getRuntimePaths().models,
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
