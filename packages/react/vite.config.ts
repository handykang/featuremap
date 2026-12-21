import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const externals = new Set([
  'react',
  'react-dom',
  'react/jsx-runtime',
  'motion',
  'motion/react',
  'lucide-react',
  'shiki',
  '@floating-ui/dom',
  '@tanstack/react-virtual',
  'clsx',
  'tailwind-merge',
  '@featuremap/schema/browser',
])

export default defineConfig({
  plugins: [react()],
  build: {
    lib: {
      entry: fileURLToPath(new URL('./src/index.ts', import.meta.url)),
      formats: ['es'],
      fileName: 'index',
    },
    rollupOptions: {
      external: (id) => externals.has(id) || id.startsWith('shiki/'),
    },
    sourcemap: true,
    emptyOutDir: true,
  },
})
