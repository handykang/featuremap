import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadFeatureMap } from '@featuremap/schema'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { build, defineConfig, type Plugin } from 'vite'

const appRoot = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(appRoot, '../..')
const virtualId = 'virtual:featuremap-examples'
const resolvedVirtualId = `\0${virtualId}`

function featuremapExamplesPlugin(): Plugin {
  const multiDir = path.join(repoRoot, 'examples/multi-file')
  const photoSorterDir = path.join(repoRoot, 'examples/photosorter')
  const chulgangDir = path.join(repoRoot, 'examples/chulgang')
  const singleFile = path.join(repoRoot, 'examples/single-file/featuremap.json')

  return {
    name: 'featuremap-examples',
    resolveId(id) {
      if (id === virtualId) return resolvedVirtualId
      return null
    },
    async load(id) {
      if (id !== resolvedVirtualId) return null
      const [multiFile, single, photoSorter, chulgang] = await Promise.all([
        loadFeatureMap(multiDir),
        loadFeatureMap(singleFile),
        loadFeatureMap(photoSorterDir),
        loadFeatureMap(chulgangDir),
      ])
      return [
        `export const multiFileDocument = ${JSON.stringify(multiFile)};`,
        `export const singleFileDocument = ${JSON.stringify(single)};`,
        `export const photoSorterDocument = ${JSON.stringify(photoSorter)};`,
        `export const chulgangDocument = ${JSON.stringify(chulgang)};`,
        '',
      ].join('\n')
    },
  }
}

async function bundleBootScript(): Promise<string> {
  const result = await build({
    configFile: false,
    logLevel: 'error',
    build: {
      write: false,
      lib: { entry: path.join(appRoot, 'src/home/boot.ts'), formats: ['iife'], name: 'featuremapHome' },
    },
  })
  const [output] = Array.isArray(result) ? result : [result]
  if (!output || !('output' in output)) throw new Error('The home page boot script was not built')
  return output.output[0].code
}

function homeBootPlugin(): Plugin {
  return {
    name: 'featuremap-home-boot',
    transformIndexHtml: {
      order: 'pre',
      async handler(_html, { path: page }) {
        if (page !== '/index.html' && page !== '/ko/index.html') return
        return [{ tag: 'script', children: await bundleBootScript(), injectTo: 'head' }]
      },
    },
  }
}

function normalizeBasePath(raw: string | undefined): string {
  const trimmed = (raw ?? '').trim()
  if (!trimmed || trimmed === '/') return '/'
  return `/${trimmed.replace(/^\/+|\/+$/g, '')}/`
}

export default defineConfig({
  appType: 'mpa',
  base: normalizeBasePath(process.env.VITE_BASE_PATH),
  plugins: [react(), tailwindcss(), featuremapExamplesPlugin(), homeBootPlugin()],
  build: {
    rollupOptions: {
      input: ['index.html', 'ko/index.html', 'demo/index.html', '404.html'].map((page) => path.join(appRoot, page)),
    },
  },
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
      {
        find: /^@featuremap\/react\/(lib|ui)\//,
        replacement: `${path.join(repoRoot, 'packages/react/src')}/$1/`,
      },
    ],
  },
})
