import { access, cp, rm } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const viewer = path.resolve(here, '../../../apps/viewer')
const dist = path.resolve(here, '../dist')
const BUNDLES = [
  { source: path.join(viewer, 'dist'), target: path.join(dist, 'viewer'), entries: ['index.html'] },
  {
    source: path.join(viewer, 'single-file/dist'),
    target: path.join(dist, 'viewer-single-file'),
    entries: ['developer/viewer.js', 'reader/viewer.js'],
  },
]

for (const { source, target, entries } of BUNDLES) {
  try {
    await Promise.all(entries.map((entry) => access(path.join(source, entry))))
  } catch {
    console.error(`viewer bundle not found at ${source}. Run "pnpm --filter @featuremap/viewer build" first.`)
    process.exit(1)
  }

  await rm(target, { recursive: true, force: true })
  await cp(source, target, { recursive: true })
  console.log(`copied viewer bundle -> ${path.relative(process.cwd(), target)}`)
}
