import electronPath from 'electron'

process.env.ELECTRON_EXEC_PATH = electronPath

await import(new URL('../node_modules/electron-vite/bin/electron-vite.js', import.meta.url))
