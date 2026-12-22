import { access } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { UsageError } from './io.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const CANDIDATES = [path.join(here, 'viewer'), path.join(here, '../dist/viewer')]

export async function resolveViewerDir(): Promise<string> {
  for (const candidate of CANDIDATES) {
    try {
      await access(path.join(candidate, 'index.html'))
      return candidate
    } catch {
      continue
    }
  }
  throw new UsageError('viewer bundle not found. Run "pnpm build" in the featuremap monorepo first.')
}
