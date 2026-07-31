import { access } from 'node:fs/promises'
import { mkdir } from 'node:fs/promises'
import path from 'node:path'

async function firstInstalled(paths) {
  for (const executable of paths) {
    if (!executable) {
      continue
    }
    try {
      await access(executable)
      return executable
    } catch (error) {
      if (error?.code !== 'ENOENT' && error?.code !== 'ENOTDIR') {
        throw error
      }
    }
  }
  return null
}

function installedBrowserPaths(vendor, channels, executable) {
  const prefixes = [
    process.env.LOCALAPPDATA,
    process.env.PROGRAMFILES,
    process.env['PROGRAMFILES(X86)'],
  ].filter(Boolean)

  return prefixes.flatMap((prefix) =>
    channels.map((channel) => path.join(prefix, vendor, channel, 'Application', executable)),
  )
}

if (process.platform === 'win32') {
  const chrome = await firstInstalled([
    process.env.CHROME_PATH,
    ...installedBrowserPaths('Google', ['Chrome SxS', 'Chrome'], 'chrome.exe'),
  ])

  if (!chrome) {
    const edge = await firstInstalled(
      installedBrowserPaths(
        'Microsoft',
        ['Edge', 'Edge Beta', 'Edge Dev', 'Edge SxS'],
        'msedge.exe',
      ),
    )
    if (!edge) {
      throw new Error('Neither Google Chrome nor Microsoft Edge was found.')
    }
    process.env.CHROME_PATH = edge
    console.info(`Google Chrome was not found. Starting Microsoft Edge: ${edge}`)
  }
}

await mkdir(path.join(import.meta.dirname, '..', '.dev-profile', 'chromium'), { recursive: true })

await import('../node_modules/wxt/bin/wxt.mjs')
