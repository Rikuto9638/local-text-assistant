import { electronApp, is, optimizer } from '@electron-toolkit/utils'
import { app, BrowserWindow, shell } from 'electron'
import { join } from 'path'
import icon from '../../resources/icon.png?asset'
import { initializeFoundryService } from './foundry/instance'
import { initializeInferenceService } from './inference/instance'
import { registerIpcHandlers } from './ipc/register-ipc-handlers'
import { initializeRuntimePaths } from './runtime-paths'
import { initializeSettingsService } from './settings/instance'

type RendererWindow = 'main' | 'overlay'

let overlayWindow: BrowserWindow | null = null

initializeRuntimePaths()

function loadRendererWindow(window: BrowserWindow, name: RendererWindow): void {
  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    void window.loadURL(
      new URL(`/windows/${name}/index.html`, process.env['ELECTRON_RENDERER_URL']).toString(),
    )
  } else {
    void window.loadFile(join(__dirname, `../renderer/windows/${name}/index.html`))
  }
}

function createMainWindow(): void {
  const mainWindow = new BrowserWindow({
    width: 900,
    height: 670,
    minWidth: 640,
    minHeight: 360,
    show: false,
    autoHideMenuBar: true,
    titleBarStyle: 'hidden',
    titleBarOverlay:
      process.platform === 'darwin'
        ? true
        : {
            color: '#f8f9fd',
            symbolColor: '#334155',
            // Leave one pixel below the native controls for the renderer border.
            height: 47,
          },
    ...(process.platform === 'linux' ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow.show()
  })

  mainWindow.webContents.setWindowOpenHandler((details) => {
    void shell.openExternal(details.url)
    return { action: 'deny' }
  })

  loadRendererWindow(mainWindow, 'main')
}

export function showOverlayWindow(): BrowserWindow {
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.show()
    overlayWindow.focus()
    return overlayWindow
  }

  overlayWindow = new BrowserWindow({
    width: 320,
    height: 120,
    show: false,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    resizable: false,
    skipTaskbar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  overlayWindow.on('ready-to-show', () => overlayWindow?.show())
  overlayWindow.on('closed', () => {
    overlayWindow = null
  })

  loadRendererWindow(overlayWindow, 'overlay')
  return overlayWindow
}

app.whenReady().then(async () => {
  await initializeSettingsService()
  initializeFoundryService()
  initializeInferenceService()
  registerIpcHandlers()

  electronApp.setAppUserModelId('com.electron')

  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  createMainWindow()

  app.on('activate', function () {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
