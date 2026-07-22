import { existsSync, mkdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { app } from 'electron'

const DEFAULT_DEV_PROFILE = 'default'
const DEV_PROFILE_ENV = 'LOCAL_TEXT_ASSISTANT_DEV_PROFILE'

export type RuntimePaths = Readonly<{
  root: string
  userData: string
  models: string
  temp: string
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

function getDevProfile(): string {
  const profile = process.env[DEV_PROFILE_ENV]

  if (profile === undefined) {
    return DEFAULT_DEV_PROFILE
  }

  if (!/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(profile) || profile.includes('..')) {
    throw new Error(
      `${DEV_PROFILE_ENV} must be a non-empty name containing only letters, numbers, underscores, or hyphens.`,
    )
  }

  return profile
}

function createRuntimePaths(root: string, userData: string): RuntimePaths {
  return Object.freeze({
    root,
    userData,
    models: path.join(root, 'models'),
    temp: path.join(root, 'temp'),
  })
}

function ensureRuntimeDirectories(paths: RuntimePaths): void {
  for (const directory of [paths.userData, paths.models, paths.temp]) {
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
    const root = path.join(workspaceRoot, 'runtime', getDevProfile())
    runtimePaths = createRuntimePaths(root, path.join(root, 'user-data'))
  }

  ensureRuntimeDirectories(runtimePaths)

  if (!app.isPackaged) {
    app.setPath('userData', runtimePaths.userData)
    app.setPath('sessionData', runtimePaths.userData)
  }
  app.setPath('temp', runtimePaths.temp)

  return runtimePaths
}

export function getRuntimePaths(): RuntimePaths {
  if (!runtimePaths) {
    throw new Error('Runtime paths have not been initialized.')
  }

  return runtimePaths
}
