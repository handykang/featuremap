import { access, cp, rm } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const source = path.resolve(here, '../../../apps/viewer/dist')
const target = path.resolve(here, '../dist/viewer')

try {
  await access(path.join(source, 'index.html'))
} catch {
  console.error(`viewer bundle not found at ${source}. Run "pnpm --filter @featuremap/viewer build" first.`)
  process.exit(1)
}

await rm(target, { recursive: true, force: true })
await cp(source, target, { recursive: true })
console.log(`copied viewer bundle -> ${path.relative(process.cwd(), target)}`)
