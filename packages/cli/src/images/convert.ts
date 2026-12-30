import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { loadFeatureMap, type FeatureMapDocument, type ResolvedTarget } from '@featuremap/schema'
import { resolveAssetPath } from '../bundle.js'
import type { CaptureBrowser } from '../capture/browser.js'
import { fingerprintOf } from '../capture/fingerprint.js'
import { isLossy, recognizeImage, type ImageContent, type ImageFormat } from '../capture/image-format.js'
import { keepOriginal } from '../capture/originals.js'
import { assertInsideRepository, findFreePath, writeImage } from '../capture/store.js'
import { isObject } from '../locale-drafts.js'
import { canBeCaptured, groupByFile, type ImageUse, type OpenMapFile } from './map-images.js'

const REASONS: Partial<Record<ImageContent, string>> = {
  animated: 'it is animated',
  other: 'it is not a PNG, JPG or WebP image',
}

export interface ConvertedImage {
  image: string
  to: string
  before: number
  after: number
  places: number
}

export interface KeptImage {
  image: string
  reason: string
}

export interface Conversion extends ConvertedImage {
  file: string
  uses: ImageUse[]
  bytes: Buffer
  fingerprint: string | undefined
  isLossySource: boolean
}

export interface ConversionPlan {
  conversions: Conversion[]
  alreadySmall: string[]
  kept: KeptImage[]
}

async function encodeSmaller(
  browser: CaptureBrowser,
  source: Buffer,
  format: ImageFormat,
): Promise<{ bytes: Buffer; fingerprint: string | undefined } | string> {
  const reason = REASONS[recognizeImage(source)]
  if (reason) return reason
  const decoded = await browser.decode(source)
  if (!decoded) return 'the browser cannot read it'
  const bytes = await browser.encode(source, format)
  if (!bytes) return 'it is too large for WebP'
  if (bytes.length >= source.length) return 'WebP would not be smaller'
  return { bytes, fingerprint: isLossy(bytes) ? fingerprintOf(decoded) : undefined }
}

function withName(reference: string, name: string): string {
  return `${reference.slice(0, reference.lastIndexOf('/') + 1)}${name}`
}

export async function planConversions(
  { root }: ResolvedTarget,
  document: FeatureMapDocument,
  mapFiles: readonly OpenMapFile[],
  browser: CaptureBrowser,
  format: ImageFormat,
): Promise<ConversionPlan> {
  const plan: ConversionPlan = { conversions: [], alreadySmall: [], kept: [] }
  const taken = new Set<string>()
  for (const [file, uses] of groupByFile(mapFiles.flatMap((mapFile) => mapFile.uses))) {
    const { image } = uses[0]!
    const source = await readFile(file).catch(() => null)
    if (!source) {
      plan.kept.push({ image, reason: 'the file is missing' })
      continue
    }
    if (recognizeImage(source) === 'webp-lossy') {
      plan.alreadySmall.push(image)
      continue
    }
    const encoded = await encodeSmaller(browser, source, format)
    if (typeof encoded === 'string') {
      plan.kept.push({ image, reason: encoded })
      continue
    }
    const { dir, name } = path.posix.parse(image)
    const isTaken = (candidate: string) => taken.has(candidate.toLowerCase())
    const to = await findFreePath(root, document, path.posix.join(dir, name), '.webp', isTaken)
    const destination = resolveAssetPath(root, to)!
    await assertInsideRepository(root, destination, to)
    taken.add(destination.toLowerCase())
    plan.conversions.push({ image, to, before: source.length, after: encoded.bytes.length, places: uses.length, file, uses, isLossySource: isLossy(source), ...encoded })
  }
  return plan
}

function rename({ to, uses, fingerprint, isLossySource }: Conversion): void {
  for (const use of uses) {
    const { view, image, isReleased } = use
    view.image = withName(image, path.posix.basename(to))
    const shot = isObject(view.shot) ? view.shot : {}
    const isOfEarlierPixels = isLossySource && shot.fingerprint !== undefined
    if (fingerprint !== undefined && !isReleased && !isOfEarlierPixels) view.shot = { ...shot, fingerprint }
  }
}

export async function applyConversions(
  map: ResolvedTarget,
  document: FeatureMapDocument,
  mapFiles: readonly OpenMapFile[],
  conversions: readonly Conversion[],
  browser: CaptureBrowser,
): Promise<void> {
  for (const { to, bytes } of conversions) await writeImage(map.root, to, bytes)
  for (const conversion of conversions) rename(conversion)
  for (const { save } of mapFiles) await save()

  const converted = await loadFeatureMap(map.kind === 'directory' ? map.root : map.entry)
  for (const { file, uses, fingerprint } of conversions) {
    const png = fingerprint === undefined || !uses.some((use) => canBeCaptured(document, use)) ? null : await browser.encode(await readFile(file), 'png')
    if (png && fingerprint) await keepOriginal(map, converted, fingerprint, png)
  }
}
