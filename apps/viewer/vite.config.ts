import path from 'node:path'
import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: [
      {
        find: /^@featuremap\/schema\/browser$/,
        replacement: path.join(repoRoot, 'packages/schema/src/browser.ts'),
      },
      {
        find: /^@featuremap\/react$/,
        replacement: path.join(repoRoot, 'packages/react/src/index.ts'),
      },
    ],
  },
})
