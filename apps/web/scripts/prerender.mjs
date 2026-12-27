import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build } from 'vite'

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const PLACEHOLDER = '<!--home-->'
const BOOT_SCRIPT_MARK = 'featuremap:language'
const PAGES = [
  { language: 'en', file: 'dist/index.html' },
  { language: 'ko', file: 'dist/ko/index.html' },
]

const outDir = await mkdtemp(path.join(appRoot, 'node_modules/.prerender-'))
try {
  await build({
    root: appRoot,
    logLevel: 'warn',
    build: { ssr: 'src/home/render.tsx', outDir, copyPublicDir: false, rollupOptions: { input: undefined } },
  })
  const { renderHome } = await import(pathToFileURL(path.join(outDir, 'render.js')).href)
  for (const { language, file } of PAGES) {
    const target = path.join(appRoot, file)
    const html = await readFile(target, 'utf8')
    for (const required of [PLACEHOLDER, BOOT_SCRIPT_MARK]) {
      if (!html.includes(required)) throw new Error(`${file} has no ${required}`)
    }
    await writeFile(target, html.replace(PLACEHOLDER, () => renderHome(language)))
  }
  console.log(`prerendered ${PAGES.map(({ file }) => file).join(', ')}`)
} finally {
  await rm(outDir, { recursive: true, force: true })
}
