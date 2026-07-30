import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'

const require = createRequire(import.meta.url)
const sdkRoot = path.dirname(require.resolve('foundry-local-sdk/package.json'))
const requestedArch = process.argv[2]

if (requestedArch !== undefined && requestedArch !== 'x64' && requestedArch !== 'arm64') {
  throw new Error(`Unsupported Foundry Local target architecture: ${requestedArch}`)
}
if (requestedArch !== undefined && requestedArch !== process.arch) {
  throw new Error(
    `Foundry Local cannot be installed for ${requestedArch} from a ${process.arch} Node.js process. Run this build with ${requestedArch} Node.js.`,
  )
}

const platformKey = `${process.platform}-${requestedArch ?? process.arch}`
const coreDirectory = path.join(sdkRoot, 'foundry-local-core', platformKey)
const extension =
  process.platform === 'win32' ? '.dll' : process.platform === 'darwin' ? '.dylib' : '.so'
const libraryPrefix = process.platform === 'win32' ? '' : 'lib'
const requiredLibraries = [
  `Microsoft.AI.Foundry.Local.Core${extension}`,
  `${libraryPrefix}onnxruntime${extension}`,
  `${libraryPrefix}onnxruntime-genai${extension}`,
]

if (process.platform === 'win32') {
  requiredLibraries.push('Microsoft.Windows.AI.MachineLearning.dll')
}

function missingLibraries() {
  return requiredLibraries.filter((library) => !existsSync(path.join(coreDirectory, library)))
}

let missing = missingLibraries()

if (missing.length === 0) {
  console.log(`[foundry-local] Native libraries already installed for ${platformKey}.`)
  process.exit(0)
}

const installerPackage =
  process.platform === 'win32' ? 'foundry-local-sdk-winml' : 'foundry-local-sdk'
const installerName =
  process.platform === 'win32' ? 'script/install-winml.cjs' : 'script/install-standard.cjs'
const installerRoot = path.dirname(require.resolve(`${installerPackage}/package.json`))
const installerPath = path.join(installerRoot, installerName)
const result = spawnSync(process.execPath, [installerPath], { stdio: 'inherit' })

if (result.error) {
  throw result.error
}
if (result.status !== 0) {
  process.exit(result.status ?? 1)
}

missing = missingLibraries()

if (missing.length > 0) {
  throw new Error(`Foundry Local installation is incomplete. Missing: ${missing.join(', ')}`)
}
