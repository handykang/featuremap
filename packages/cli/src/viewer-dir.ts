import { access } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { UsageError } from './io.js'

const here = path.dirname(fileURLToPath(import.meta.url))

async function findBundle(folder: string, entry: string): Promise<string> {
  for (const candidate of [path.join(here, folder), path.join(here, '../dist', folder)]) {
    try {
      await access(path.join(candidate, entry))
      return candidate
    } catch {
      continue
    }
  }
  throw new UsageError('viewer bundle not found. Run "pnpm build" in the featuremap monorepo first.')
}

export function resolveViewerDir(): Promise<string> {
  return findBundle('viewer', 'index.html')
}

export function resolveSingleFileViewerDir(audience: 'developer' | 'reader'): Promise<string> {
  return findBundle(`viewer-single-file/${audience}`, 'viewer.js')
}
