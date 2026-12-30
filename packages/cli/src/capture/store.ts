import { access, readdir, readFile, realpath, stat } from 'node:fs/promises'
import path from 'node:path'
import { FLOWS_DIR_NAME, type FeatureMapDocument, type Flow, type Language, type ResolvedTarget, type View } from '@featuremap/schema'
import { isLocalImage, listLocalImages, listTranslatedImages, resolveAssetPath } from '../bundle.js'
import { openRepository } from '../git/repository.js'
import { UsageError } from '../io.js'
import { stringifyLike, writeAtomically } from '../json-files.js'
import { isWritable, newExtensionFor, WRITABLE_EXTENSIONS, type ImageFormat } from './image-format.js'
import type { CaptureTarget } from './plan.js'

export const DEFAULT_SHOTS_DIR = 'shots'

export type Shot = NonNullable<View['shot']>

interface RawView {
  image?: string
  checkedAt?: string
  shot?: Shot
}

interface RawFlow {
  cards?: Array<{ id?: string; views?: Record<string, RawView | null> }>
}

async function exists(file: string): Promise<boolean> {
  return access(file).then(() => true, () => false)
}

async function isFile(file: string): Promise<boolean> {
  return stat(file).then((info) => info.isFile(), () => false)
}

export function fileNamePart(text: string): string {
  return text.replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^-+|-+$/g, '') || 'screen'
}

async function realPathOfNearest(folder: string): Promise<string> {
  return realpath(folder).catch((error: unknown) => {
    const parent = path.dirname(folder)
    if (parent === folder) throw error
    return realPathOfNearest(parent)
  })
}

export async function assertInsideRepository(root: string, file: string, reference: string): Promise<void> {
  const top = await openRepository(root, 'capture').then((repository) => repository.top, () => root)
  const relative = path.relative(await realpath(top), await realPathOfNearest(path.dirname(file)))
  const isOutside = relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)
  if (isOutside) throw new UsageError(`${reference} is in a linked folder that leads outside the repository`)
}

export function countUses(root: string, document: FeatureMapDocument, file: string): number {
  const releasedFlows = document.versions.flatMap(({ snapshot }) =>
    snapshot && typeof snapshot === 'object' ? snapshot.flows : [],
  )
  const images = [...listLocalImages(document.flows), ...listLocalImages(releasedFlows), ...listTranslatedImages(document).filter(isLocalImage)]
  return images.filter((reference) => resolveAssetPath(root, reference) === file).length
}

export async function findUnusedImage(
  root: string,
  document: FeatureMapDocument,
  previous: string | undefined,
  next: string | undefined,
): Promise<string | undefined> {
  if (!previous || previous === next || !isLocalImage(previous)) return undefined
  const file = resolveAssetPath(root, previous)
  const isOnlyUse = file !== null && countUses(root, document, file) === 1
  return isOnlyUse && (await isFile(file)) ? previous : undefined
}

export interface ImagePlace {
  field: string
  image: string | undefined
  folder: string
  name: string
  format: ImageFormat
}

export function placeOfImage(target: CaptureTarget, image: string | undefined, format: ImageFormat): ImagePlace {
  const name = `${fileNamePart(target.cardId)}-${fileNamePart(target.column)}`
  return { field: `views.${target.column}.image`, image, folder: DEFAULT_SHOTS_DIR, name, format }
}

export function placeOfTranslatedImage(
  target: CaptureTarget,
  images: { own: string | undefined; default: string },
  defaultLanguage: Language,
  format: ImageFormat,
): ImagePlace {
  const place = placeOfImage(target, images.own, format)
  const field = `the ${target.language} ${place.field}`
  if (!isLocalImage(images.default)) return { ...place, field, folder: path.posix.join(place.folder, target.language) }
  const { dir, name } = path.posix.parse(images.default)
  const shared = path.posix.basename(dir) === defaultLanguage ? path.posix.dirname(dir) : dir
  return { ...place, field, folder: path.posix.join(shared, target.language), name }
}

export async function chooseImagePath(root: string, document: FeatureMapDocument, place: ImagePlace): Promise<string> {
  const usesOf = (file: string) => countUses(root, document, file)
  const current = place.image && isLocalImage(place.image) ? place.image : undefined
  const currentFile = current ? resolveAssetPath(root, current) : null
  const hasSupportedFormat = current !== undefined && isWritable(current)

  if (current && currentFile && hasSupportedFormat && usesOf(currentFile) === 1) return current
  if (current && currentFile && !hasSupportedFormat && !(await exists(currentFile))) {
    throw new UsageError(
      `${place.field} is "${current}", but capture can only write ${WRITABLE_EXTENSIONS.join(' and ')}. Change the extension, or leave image out`,
    )
  }

  const directory = current && currentFile && hasSupportedFormat ? path.posix.dirname(current) : place.folder
  const extension = current && hasSupportedFormat ? path.posix.extname(current) : newExtensionFor(place.format)
  return findFreePath(root, document, path.posix.join(directory, place.name), extension)
}

export async function findFreePath(
  root: string,
  document: FeatureMapDocument,
  base: string,
  extension: string,
  isReserved: (file: string) => boolean = () => false,
): Promise<string> {
  for (let attempt = 1; ; attempt += 1) {
    const candidate = `${base}${attempt === 1 ? '' : `-${attempt}`}${extension}`
    const file = resolveAssetPath(root, candidate)
    if (file && !isReserved(file) && countUses(root, document, file) === 0 && !(await exists(file))) return candidate
  }
}

export async function readCurrentImage(root: string, image: string | undefined): Promise<Buffer | null> {
  const file = image && isLocalImage(image) ? resolveAssetPath(root, image) : null
  return file !== null && (await isFile(file)) ? readFile(file) : null
}

export async function flowFiles({ kind, root, entry }: ResolvedTarget): Promise<string[]> {
  if (kind === 'file') return [entry]
  const directory = path.join(root, FLOWS_DIR_NAME)
  const names = await readdir(directory)
  return names.filter((name) => name.endsWith('.json')).map((name) => path.join(directory, name))
}

type SavedView = Pick<View, 'image' | 'checkedAt' | 'shot'>

export async function updateView(resolved: ResolvedTarget, target: CaptureTarget, patch: SavedView): Promise<void> {
  for (const file of await flowFiles(resolved)) {
    const original = await readFile(file, 'utf8')
    const raw = JSON.parse(original) as RawFlow & { flows?: RawFlow[] }
    const flows = resolved.kind === 'file' ? (raw.flows ?? []) : [raw]
    const card = flows.flatMap(({ cards }) => cards ?? []).find(({ id }) => id === target.cardId)
    if (!card) continue
    card.views = { ...card.views, [target.column]: { ...card.views?.[target.column], ...patch } }
    await writeAtomically(file, stringifyLike(original, raw))
    return
  }
  throw new UsageError(`featuremap capture: card "${target.cardId}" disappeared while capturing`)
}

export async function writeImage(root: string, image: string, bytes: Uint8Array): Promise<void> {
  const file = resolveAssetPath(root, image)
  if (!file) throw new UsageError(`image path leaves the featuremap directory: ${image}`)
  await assertInsideRepository(root, file, image)
  await writeAtomically(file, bytes)
}
