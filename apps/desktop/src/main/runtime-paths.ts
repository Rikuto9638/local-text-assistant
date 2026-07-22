import { existsSync, mkdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { app } from 'electron'

export type RuntimePaths = Readonly<{
  userData: string
  appData: string
}>

let runtimePaths: RuntimePaths | undefined

function isFile(filePath: string): boolean {
  return existsSync(filePath) && statSync(filePath).isFile()
}

function findWorkspaceRoot(startPath: string): string {
  let currentPath = path.resolve(startPath)

  if (!statSync(currentPath).isDirectory()) {
    currentPath = path.dirname(currentPath)
  }

  while (true) {
    if (
      isFile(path.join(currentPath, 'pnpm-workspace.yaml')) &&
      isFile(path.join(currentPath, 'package.json'))
    ) {
      return currentPath
    }

    const parentPath = path.dirname(currentPath)
    if (parentPath === currentPath) {
      throw new Error(`Could not find the pnpm workspace root from application path: ${startPath}`)
    }

    currentPath = parentPath
  }
}

function createRuntimePaths(appData: string, userData: string): RuntimePaths {
  return Object.freeze({
    userData,
    appData,
  })
}

function ensureRuntimeDirectories(paths: RuntimePaths): void {
  for (const directory of [paths.userData, paths.appData]) {
    mkdirSync(directory, { recursive: true })
  }
}

export function initializeRuntimePaths(): RuntimePaths {
  if (runtimePaths) {
    return runtimePaths
  }

  if (app.isPackaged) {
    const userData = app.getPath('userData')
    runtimePaths = createRuntimePaths(userData, userData)
  } else {
    const workspaceRoot = findWorkspaceRoot(app.getAppPath())
    const runtimeDirectory = path.join(workspaceRoot, 'runtime')
    runtimePaths = createRuntimePaths(
      path.join(runtimeDirectory, 'app-data'),
      path.join(runtimeDirectory, 'user-data'),
    )
  }

  ensureRuntimeDirectories(runtimePaths)
  app.setPath('appData', runtimePaths.appData)

  if (!app.isPackaged) {
    app.setPath('userData', runtimePaths.userData)
    app.setPath('sessionData', runtimePaths.userData)
  }

  return runtimePaths
}

export function getRuntimePaths(): RuntimePaths {
  if (!runtimePaths) {
    throw new Error('Runtime paths have not been initialized.')
  }

  return runtimePaths
}
