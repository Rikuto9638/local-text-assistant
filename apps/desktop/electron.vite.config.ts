import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'electron-vite'

export default defineConfig({
  main: {
    resolve: {
      tsconfigPaths: true,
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
  },
})
