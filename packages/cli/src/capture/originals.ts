import { readdir, readFile, rm } from 'node:fs/promises'
import path from 'node:path'
import type { FeatureMapDocument, ResolvedTarget } from '@featuremap/schema'
import { assertInsideRepository, writeAtomically } from './store.js'

export const ORIGINALS_DIR = '.featuremap-cache'

const IGNORE_EVERYTHING = '*\n'
const ORIGINAL_NAME = /^[0-9a-f]{64}\.png$/

function nameOf(fingerprint: string): string {
  return `${fingerprint.replace(/^sha256:/, '')}.png`
}

function folderOf({ root, entry }: ResolvedTarget): string {
  return path.join(root, ORIGINALS_DIR, path.basename(entry))
}

export async function readOriginal(map: ResolvedTarget, fingerprint: string): Promise<Buffer | null> {
  return readFile(path.join(folderOf(map), nameOf(fingerprint))).catch(() => null)
}

function listFingerprints({ flows }: FeatureMapDocument): string[] {
  return flows.flatMap(({ cards }) =>
    cards.flatMap(({ views }) => Object.values(views ?? {}).flatMap((view) => view?.shot?.fingerprint ?? [])),
  )
}

export async function keepOriginal(map: ResolvedTarget, document: FeatureMapDocument, fingerprint: string, png: Buffer): Promise<void> {
  const folder = folderOf(map)
  const file = path.join(folder, nameOf(fingerprint))
  await assertInsideRepository(map.root, file, ORIGINALS_DIR)
  await writeAtomically(path.join(map.root, ORIGINALS_DIR, '.gitignore'), IGNORE_EVERYTHING)
  await writeAtomically(file, png)

  const inUse = new Set([...listFingerprints(document), fingerprint].map(nameOf))
  const unused = (await readdir(folder)).filter((name) => ORIGINAL_NAME.test(name) && !inUse.has(name))
  await Promise.all(unused.map((name) => rm(path.join(folder, name), { force: true })))
}
