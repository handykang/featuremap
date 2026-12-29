import { defineConfig, mergeConfig } from 'vite'
import base from './vite.config'

const CODE_HIGHLIGHTER = /^shiki\//

export default defineConfig(({ mode }) =>
  mergeConfig(base, {
    build: {
      outDir: `single-file/dist/${mode}`,
      cssCodeSplit: false,
      modulePreload: false,
      rollupOptions: {
        input: 'src/main.tsx',
        external: mode === 'reader' ? CODE_HIGHLIGHTER : [],
        output: {
          format: 'iife',
          inlineDynamicImports: true,
          entryFileNames: 'viewer.js',
          assetFileNames: 'viewer[extname]',
        },
      },
    },
  }),
)
