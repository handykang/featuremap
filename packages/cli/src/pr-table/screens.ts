import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import {
  FLOWS_DIR_NAME,
  loadFeatureMap,
  type Column,
  type FeatureMapDocument,
  type ResolvedTarget,
} from '@featuremap/schema'
import { isLocalImage, resolveAssetPath } from '../bundle.js'
import { fingerprintOf, type DecodedImage } from '../capture/fingerprint.js'
import { isLossy } from '../capture/image-format.js'
import type { IsSameScreen } from '../capture/same-screen.js'
import { listFilesAt, readFileAt, type Repository } from '../git/repository.js'

export interface ChangedScreen {
  cardId: string
  title: string
  column: Column
  before: Buffer | null
  after: Buffer | null
  fingerprints: { before: string | undefined; after: string | undefined }
}

type ReadImage = (reference: string) => Promise<Buffer | null>

export interface MapState {
  document: FeatureMapDocument
  readImage: ReadImage
}

function withoutVersionsAndTranslations(entry: Buffer): string {
  try {
    const { locales: _locales, ...map } = JSON.parse(entry.toString())
    return JSON.stringify({ ...map, versions: [] })
  } catch {
    return entry.toString()
  }
}

export function readMapFiles(document: FeatureMapDocument, { root }: ResolvedTarget): MapState {
  const readImage: ReadImage = async (reference) => {
    const file = resolveAssetPath(root, reference)
    return file ? readFile(file).catch(() => null) : null
  }
  return { document, readImage }
}

export async function loadMapAt(repository: Repository, sha: string, { kind, entry }: ResolvedTarget): Promise<MapState | null> {
  const inRepository = (file: string) => path.posix.join(repository.folder, file)
  const entryName = path.basename(entry)
  const files = new Set(await listFilesAt(repository, sha))
  if (!files.has(inRepository(entryName))) return null

  const isFlow = (file: string) =>
    kind === 'directory' && file.endsWith('.json') && path.posix.dirname(file) === inRepository(FLOWS_DIR_NAME)
  const root = await mkdtemp(path.join(os.tmpdir(), 'featuremap-before-'))
  try {
    await writeFile(path.join(root, entryName), withoutVersionsAndTranslations(await readFileAt(repository, sha, inRepository(entryName))))
    await mkdir(path.join(root, FLOWS_DIR_NAME))
    for (const file of [...files].filter(isFlow)) {
      await writeFile(path.join(root, FLOWS_DIR_NAME, path.basename(file)), await readFileAt(repository, sha, file))
    }
    const readImage: ReadImage = async (reference) => {
      const file = inRepository(reference.replace(/^\/+/, ''))
      return files.has(file) ? readFileAt(repository, sha, file) : null
    }
    return { document: await loadFeatureMap(kind === 'directory' ? root : path.join(root, entryName)), readImage }
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}

function listScreens(state: MapState | null) {
  const screens = (state?.document.flows ?? []).flatMap(({ cards }) =>
    cards.flatMap(({ id, title, views }) =>
      state!.document.meta.columns.flatMap((column) => {
        const { image, shot } = views?.[column.key] ?? {}
        return image && isLocalImage(image) ? [{ key: JSON.stringify([id, column.key]), cardId: id, title, column, image, fingerprint: shot?.fingerprint }] : []
      }),
    ),
  )
  return new Map(screens.map((screen) => [screen.key, screen]))
}

export async function findChangedScreens(past: MapState | null, current: MapState): Promise<ChangedScreen[]> {
  const before = listScreens(past)
  const after = listScreens(current)

  const changed: ChangedScreen[] = []
  for (const key of new Set([...after.keys(), ...before.keys()])) {
    const [old, latest] = [before.get(key), after.get(key)]
    const { cardId, title, column } = (latest ?? old)!
    const oldImage = old ? await past!.readImage(old.image) : null
    const latestImage = latest ? await current.readImage(latest.image) : null
    const isSame = oldImage === latestImage || (oldImage !== null && latestImage !== null && oldImage.equals(latestImage))
    const fingerprints = { before: old?.fingerprint, after: latest?.fingerprint }
    if (!isSame) changed.push({ cardId, title, column, before: oldImage, after: latestImage, fingerprints })
  }
  return changed
}

type Decode = (image: Buffer) => Promise<DecodedImage | null>

async function wasOnlyCompressed({ before, after, fingerprints }: ChangedScreen, decode: Decode): Promise<boolean> {
  if (!before || !after || (!isLossy(before) && !isLossy(after))) return false
  const [decodedBefore, decodedAfter] = [await decode(before), await decode(after)]
  if (!decodedBefore || !decodedAfter) return false
  const hasSameSize = decodedBefore.width === decodedAfter.width && decodedBefore.pixels.length === decodedAfter.pixels.length
  const wasMadeFrom = (compressed: Buffer, recorded: string | undefined, original: DecodedImage) => isLossy(compressed) && recorded === fingerprintOf(original)
  return hasSameSize && (wasMadeFrom(after, fingerprints.after, decodedBefore) || wasMadeFrom(before, fingerprints.before, decodedAfter))
}

export async function leaveOutSameScreens(changed: readonly ChangedScreen[], isSameScreen: IsSameScreen, decode: Decode): Promise<ChangedScreen[]> {
  const kept: ChangedScreen[] = []
  for (const screen of changed) {
    const { before, after } = screen
    const isSame = before !== null && after !== null && ((await isSameScreen(before, after)) || (await wasOnlyCompressed(screen, decode)))
    if (!isSame) kept.push(screen)
  }
  return kept
}
