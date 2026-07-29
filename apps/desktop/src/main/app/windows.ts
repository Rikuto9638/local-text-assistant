import { app, BrowserWindow, shell } from 'electron'
import { electronApp, is } from '@electron-toolkit/utils'
import { join } from 'node:path'
import icon from '../../../resources/icon.png?asset'

type RendererWindow = 'main' | 'overlay'

let mainWindow: BrowserWindow | null = null

function loadRendererWindow(window: BrowserWindow, name: RendererWindow): Promise<void> {
  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    return window.loadURL(
      new URL(`/windows/${name}/index.html`, process.env['ELECTRON_RENDERER_URL']).toString(),
    )
  }
  return window.loadFile(join(__dirname, `../renderer/windows/${name}/index.html`))
}

export function createMainWindow(): BrowserWindow {
  if (mainWindow && !mainWindow.isDestroyed()) {
    return mainWindow
  }

  mainWindow = new BrowserWindow({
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

  mainWindow.on('ready-to-show', () => mainWindow?.show())
  mainWindow.on('closed', () => {
    mainWindow = null
    if (process.platform !== 'darwin') {
      app.quit()
    }
  })
  mainWindow.webContents.setWindowOpenHandler((details) => {
    void shell.openExternal(details.url)
    return { action: 'deny' }
  })
  void loadRendererWindow(mainWindow, 'main')
  return mainWindow
}

export function createOverlayWindow(): {
  window: BrowserWindow
  ready: Promise<void>
} {
  const window = new BrowserWindow({
    width: 320,
    height: 120,
    show: false,
    opacity: 0,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    focusable: false,
    resizable: false,
    skipTaskbar: true,
    hasShadow: false,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  window.setIgnoreMouseEvents(true)
  window.webContents.on('before-input-event', (event) => {
    event.preventDefault()
  })

  const ready = loadRendererWindow(window, 'overlay').then(() => {
    if (process.platform === 'win32' && !window.isDestroyed()) {
      window.showInactive()
    }
  })

  return {
    window,
    ready,
  }
}

export function configureElectronWindows(): void {
  electronApp.setAppUserModelId('com.electron')
}
