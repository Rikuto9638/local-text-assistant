import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'

const require = createRequire(import.meta.url)

type FoundryNativeAddon = {
  loadLibrary: (libraryPath: string, dependencyPaths?: string[]) => void
}

// Foundry Local SDK 1.2.3 does not preload the dependency chain for its
// dynamically downloaded CUDA EP. The native loader requires dependency order.
const CUDA_DEPENDENCIES = [
  'cublasLt64_12.dll',
  'cublas64_12.dll',
  'cufft64_11.dll',
  'cudart64_12.dll',
  'cudnn_graph64_9.dll',
  'cudnn_ops64_9.dll',
  'cudnn_adv64_9.dll',
  'cudnn_engines_precompiled64_9.dll',
  'cudnn_engines_runtime_compiled64_9.dll',
  'cudnn_heuristic64_9.dll',
  'cudnn64_9.dll',
  'onnxruntime_providers_cuda.dll',
  'onnxruntime-genai-cuda.dll',
] as const

function assertFilesExist(paths: string[]): void {
  const missingPath = paths.find((filePath) => !fs.existsSync(filePath))
  if (missingPath) {
    throw new Error(`Foundry CUDA runtime dependency is missing: ${missingPath}`)
  }
}

export function preloadWindowsCudaRuntime(foundryDataDirectory: string): void {
  if (process.platform !== 'win32' || process.arch !== 'x64') {
    return
  }

  const cudaDirectory = path.join(foundryDataDirectory, 'ep', 'cuda-ep')
  if (!fs.existsSync(cudaDirectory)) {
    return
  }

  const sdkRoot = path.dirname(require.resolve('foundry-local-sdk/package.json'))
  const coreDirectory = path.join(sdkRoot, 'foundry-local-core', 'win32-x64')
  const coreLibrary = path.join(coreDirectory, 'Microsoft.AI.Foundry.Local.Core.dll')
  const dependencies = [
    path.join(coreDirectory, 'onnxruntime_providers_shared.dll'),
    ...CUDA_DEPENDENCIES.map((name) => path.join(cudaDirectory, name)),
    path.join(coreDirectory, 'onnxruntime.dll'),
    path.join(coreDirectory, 'onnxruntime-genai.dll'),
  ]
  const addonPath = path.join(sdkRoot, 'prebuilds', 'win32-x64', 'foundry_local_napi.node')

  assertFilesExist([addonPath, coreLibrary, ...dependencies])

  const addon = require(addonPath) as FoundryNativeAddon
  addon.loadLibrary(coreLibrary, dependencies)
}
