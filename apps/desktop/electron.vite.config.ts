import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'electron-vite'
import { resolve } from 'node:path'

export default defineConfig({
  main: {
    resolve: {
      tsconfigPaths: true,
    },
    build: {
      externalizeDeps: {
        exclude: ['@local-text-assistant/protocols'],
      },
    },
  },
  preload: {
    resolve: {
      tsconfigPaths: true,
    },
  },
  renderer: {
    resolve: {
      tsconfigPaths: true,
    },
    plugins: [react(), tailwindcss()],
    build: {
      rollupOptions: {
        input: {
          main: resolve(__dirname, 'src/renderer/windows/main/index.html'),
          overlay: resolve(__dirname, 'src/renderer/windows/overlay/index.html'),
        },
      },
    },
  },
})
