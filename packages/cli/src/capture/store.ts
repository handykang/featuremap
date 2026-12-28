import { access, mkdir, readdir, readFile, rename, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { FLOWS_DIR_NAME, type FeatureMapDocument, type Flow, type ResolvedTarget, type View } from '@featuremap/schema'
import { isLocalImage, listLocalImages, resolveAssetPath } from '../bundle.js'
import { UsageError } from '../io.js'
import { imageFormatOf } from './image-format.js'
import type { CaptureTarget } from './plan.js'

export const DEFAULT_SHOTS_DIR = 'shots'
const DEFAULT_EXTENSION = '.png'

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

export async function writeAtomically(file: string, content: string | Uint8Array): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true })
  const temporary = `${file}.${process.pid}.tmp`
  await writeFile(temporary, content)
  await rename(temporary, file)
}

function countUses(root: string, document: FeatureMapDocument, file: string): number {
  const releasedFlows = document.versions.flatMap(({ snapshot }) =>
    snapshot && typeof snapshot === 'object' ? snapshot.flows : [],
  )
  const countIn = (flows: Iterable<Flow>) =>
    listLocalImages(flows).filter((reference) => resolveAssetPath(root, reference) === file).length
  return countIn(document.flows) + countIn(releasedFlows)
}

export async function findUnusedImage(
  root: string,
  document: FeatureMapDocument,
  previous: string | undefined,
  next: string,
): Promise<string | undefined> {
  if (!previous || previous === next || !isLocalImage(previous)) return undefined
  const file = resolveAssetPath(root, previous)
  const isOnlyUse = file !== null && countUses(root, document, file) === 1
  return isOnlyUse && (await isFile(file)) ? previous : undefined
}

export async function chooseImagePath(root: string, document: FeatureMapDocument, target: CaptureTarget): Promise<string> {
  const usesOf = (file: string) => countUses(root, document, file)
  const current = target.image && isLocalImage(target.image) ? target.image : undefined
  const currentFile = current ? resolveAssetPath(root, current) : null
  const hasSupportedFormat = current !== undefined && imageFormatOf(current) !== undefined

  if (current && currentFile && hasSupportedFormat && usesOf(currentFile) === 1) return current

  const directory = current && currentFile && hasSupportedFormat ? path.posix.dirname(current) : DEFAULT_SHOTS_DIR
  const extension = current && hasSupportedFormat ? path.posix.extname(current) : DEFAULT_EXTENSION
  const name = `${fileNamePart(target.cardId)}-${fileNamePart(target.column)}`
  for (let attempt = 1; ; attempt += 1) {
    const candidate = path.posix.join(directory, `${name}${attempt === 1 ? '' : `-${attempt}`}${extension}`)
    const file = resolveAssetPath(root, candidate)
    if (file && usesOf(file) === 0 && !(await exists(file))) return candidate
  }
}

export async function readCurrentImage(root: string, target: CaptureTarget): Promise<Buffer | null> {
  const file = target.image && isLocalImage(target.image) ? resolveAssetPath(root, target.image) : null
  return file !== null && (await isFile(file)) ? readFile(file) : null
}

async function flowFiles({ kind, root, entry }: ResolvedTarget): Promise<string[]> {
  if (kind === 'file') return [entry]
  const directory = path.join(root, FLOWS_DIR_NAME)
  const names = await readdir(directory)
  return names.filter((name) => name.endsWith('.json')).map((name) => path.join(directory, name))
}

export function stringifyLike(original: string, value: unknown): string {
  const indent = /^[{[]\r?\n([ \t]+)/.exec(original)?.[1] ?? 2
  return `${JSON.stringify(value, null, indent)}${original.endsWith('\n') ? '\n' : ''}`
}

async function updateView(resolved: ResolvedTarget, target: CaptureTarget, patch: RawView): Promise<void> {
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

export function markChecked(resolved: ResolvedTarget, target: CaptureTarget, checkedAt: string): Promise<void> {
  return updateView(resolved, target, { checkedAt })
}

export async function saveShot(
  resolved: ResolvedTarget,
  target: CaptureTarget,
  { bytes, ...view }: { image: string; bytes: Uint8Array; checkedAt: string; shot: Shot },
): Promise<void> {
  const file = resolveAssetPath(resolved.root, view.image)
  if (!file) throw new UsageError(`featuremap capture: image path leaves the featuremap directory: ${view.image}`)
  await writeAtomically(file, bytes)
  await updateView(resolved, target, view)
}
