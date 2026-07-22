import { electronApp, is, optimizer } from '@electron-toolkit/utils'
import { app, BrowserWindow, dialog, ipcMain, shell, type OpenDialogOptions } from 'electron'
import { join } from 'path'
import icon from '../../resources/icon.png?asset'
import { infer } from './foundry'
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
    shell.openExternal(details.url)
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

// This method will be called when Electron has finished
// initialization and is ready to create browser windows.
// Some APIs can only be used after this event occurs.
app.whenReady().then(async () => {
  await initializeSettingsService()

  // Set app user model id for windows
  electronApp.setAppUserModelId('com.electron')

  // Default open or close DevTools by F12 in development
  // and ignore CommandOrControl + R in production.
  // see https://github.com/alex8088/electron-toolkit/tree/master/packages/utils
  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  ipcMain.handle('assistant:infer', (_event, prompt: unknown) => {
    if (typeof prompt !== 'string') {
      throw new TypeError('プロンプトは文字列で指定してください。')
    }

    return infer(prompt)
  })

  ipcMain.handle('settings:select-model-directory', async (event) => {
    const ownerWindow = BrowserWindow.fromWebContents(event.sender)
    const options: OpenDialogOptions = {
      properties: ['openDirectory', 'createDirectory'],
    }
    const result = ownerWindow
      ? await dialog.showOpenDialog(ownerWindow, options)
      : await dialog.showOpenDialog(options)

    return result.canceled ? null : (result.filePaths[0] ?? null)
  })

  createMainWindow()

  app.on('activate', function () {
    // On macOS it's common to re-create a window in the app when the
    // dock icon is clicked and there are no other windows open.
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow()
  })
})

// Quit when all windows are closed, except on macOS. There, it's common
// for applications and their menu bar to stay active until the user quits
// explicitly with Cmd + Q.
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

// In this file you can include the rest of your app's specific main process
// code. You can also put them in separate files and require them here.
