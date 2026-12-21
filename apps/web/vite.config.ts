import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadFeatureMap } from '@featuremap/schema'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

const appRoot = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(appRoot, '../..')
const virtualId = 'virtual:featuremap-examples'
const resolvedVirtualId = `\0${virtualId}`

function featuremapExamplesPlugin(): Plugin {
  const multiDir = path.join(repoRoot, 'examples/multi-file')
  const singleFile = path.join(repoRoot, 'examples/single-file/featuremap.json')

  return {
    name: 'featuremap-examples',
    resolveId(id) {
      if (id === virtualId) return resolvedVirtualId
      return null
    },
    async load(id) {
      if (id !== resolvedVirtualId) return null
      const [multiFile, single] = await Promise.all([
        loadFeatureMap(multiDir),
        loadFeatureMap(singleFile),
      ])
      return `export const multiFileDocument = ${JSON.stringify(multiFile)};\nexport const singleFileDocument = ${JSON.stringify(single)};\n`
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), featuremapExamplesPlugin()],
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
