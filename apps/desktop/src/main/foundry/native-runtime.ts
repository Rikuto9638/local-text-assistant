import { spawnSync } from 'child_process'
import fs from 'fs'
import { createRequire } from 'module'
import path from 'path'

const require = createRequire(import.meta.url)

function resolvePackageRoot(packageName: string): string {
  return path.dirname(require.resolve(`${packageName}/package.json`))
}

function hasPackage(packageName: string): boolean {
  try {
    require.resolve(`${packageName}/package.json`)
    return true
  } catch {
    return false
  }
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

export function ensureFoundryLocalCore(): string {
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
