import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: [
      {
        find: /^@featuremap\/schema\/browser$/,
        replacement: fileURLToPath(new URL('./packages/schema/src/browser.ts', import.meta.url)),
      },
      {
        find: /^@featuremap\/schema$/,
        replacement: fileURLToPath(new URL('./packages/schema/src/index.ts', import.meta.url)),
      },
      {
        find: /^@featuremap\/react$/,
        replacement: fileURLToPath(new URL('./packages/react/src/index.ts', import.meta.url)),
      },
      {
        find: /^@featuremap\/react\/(lib|ui)\//,
        replacement: `${fileURLToPath(new URL('./packages/react/src', import.meta.url))}/$1/`,
      },
    ],
  },
  test: {
    include: ['packages/*/test/**/*.test.{ts,tsx}', 'apps/*/test/**/*.test.{ts,tsx}'],
    sequence: { shuffle: true },
    env: { TZ: 'UTC' },
  },
})
