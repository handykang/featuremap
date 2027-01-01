import { stat } from 'node:fs/promises'
import path from 'node:path'
import {
  listFieldsHiddenFromReaders,
  listLocaleViews,
  loadFeatureMap,
  resolveTarget,
  toReaderDocument,
  type Column,
  type FeatureMapDocument,
  type Flow,
  type HiddenField,
  type ShownChecks,
  type ValidationIssue,
} from '@featuremap/schema'
import { selectFlows, type IncludedFlow, type LeftOut } from './flow-selection.js'

export type ReaderTheme = 'light' | 'dark' | 'system'

export interface ReaderButton {
  label: string
  href: string
}

export interface ReaderPayload {
  theme: ReaderTheme
  home?: string
  logo?: string
  button?: ReaderButton
}

export type BundlePayload =
  | { ok: true; document: FeatureMapDocument; assetBase: string; files?: Record<string, string>; title: string; reader?: ReaderPayload; checks?: ShownChecks }
  | { ok: false; issues: ValidationIssue[] }

export interface LoadedBundle {
  document: FeatureMapDocument
  wholeDocument: FeatureMapDocument
  includedFlows: IncludedFlow[]
  leftOut: LeftOut
  root: string
  assets: string[]
  missingAssets: string[]
  hiddenFields: HiddenField[]
  unconfirmedImages: UnconfirmedImages
}

export interface UnconfirmedImages {
  rejected: number
  unverified: number
}

const ONLINE_URL = /^(?:https?:)?\/\//i
const EXTERNAL_URL = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i

function* flowsOf(document: FeatureMapDocument): Iterable<Flow> {
  yield* document.flows
  for (const version of document.versions) {
    if (version.snapshot && typeof version.snapshot === 'object') yield* version.snapshot.flows
  }
}

export function isLocalImage(reference: string): boolean {
  return !EXTERNAL_URL.test(reference)
}

export function listTranslatedImages({ locales }: FeatureMapDocument): string[] {
  return Object.values(locales ?? {}).flatMap(({ cards }) =>
    Object.values(cards ?? {}).flatMap(({ views }) => Object.values(views ?? {}).flatMap(({ image }) => (image ? [image] : []))),
  )
}

function listImages(flows: Iterable<Flow>): string[] {
  return [...flows].flatMap(({ cards }) =>
    cards.flatMap(({ views }) => Object.values(views ?? {}).flatMap((view) => (view?.image ? [view.image] : []))),
  )
}

export function listLocalImages(flows: Iterable<Flow>): string[] {
  return listImages(flows).filter(isLocalImage)
}

export function collectAssetReferences(document: FeatureMapDocument): string[] {
  const videos = (document.replays ?? []).map(({ video }) => video).filter(isLocalImage)
  return [...new Set([...listLocalImages(flowsOf(document)), ...listTranslatedImages(document).filter(isLocalImage), ...videos])].sort()
}

export function listOnlineReferences(document: FeatureMapDocument): string[] {
  const videos = (document.replays ?? []).map(({ video }) => video)
  return [...new Set([...listImages(flowsOf(document)), ...listTranslatedImages(document), ...videos])].filter((reference) => ONLINE_URL.test(reference)).sort()
}

export function assetName(reference: string): string {
  return reference.replace(/^\/+/, '')
}

export function resolveAssetPath(root: string, reference: string): string | null {
  const absolute = path.resolve(root, assetName(reference))
  const relative = path.relative(root, absolute)
  if (relative === '' || relative.startsWith('..') || path.isAbsolute(relative)) return null
  return absolute
}

export function countUnconfirmedImages({ flows, locales }: FeatureMapDocument, columns: readonly Column[]): UnconfirmedImages {
  const verdicts = new Map<string, Set<string | undefined>>()
  for (const { views } of flows.flatMap(({ cards }) => cards)) {
    for (const { key } of columns) {
      const { image, shot } = views?.[key] ?? {}
      if (image) verdicts.set(image, (verdicts.get(image) ?? new Set()).add(shot?.verification))
    }
  }
  const translated = Object.values(locales ?? {}).flatMap(listLocaleViews).filter(({ column }) => columns.some(({ key }) => key === column))
  for (const { view } of translated) {
    if (view.image) verdicts.set(view.image, (verdicts.get(view.image) ?? new Set()).add(view.shot?.verification))
  }
  const images = [...verdicts.values()]
  const rejected = images.filter((found) => found.has('rejected')).length
  const verified = images.filter((found) => found.size === 1 && found.has('verified')).length
  return { rejected, unverified: images.length - rejected - verified }
}

export interface LoadOptions {
  isReader?: boolean
  flows?: readonly string[]
}

export async function loadBundle(targetPath: string, { isReader = false, flows = [] }: LoadOptions = {}): Promise<LoadedBundle> {
  const wholeDocument = await loadFeatureMap(targetPath)
  const { document: loaded, includedFlows, leftOut } = selectFlows(wholeDocument, flows)
  const document = isReader ? toReaderDocument(loaded) : loaded
  const { root } = await resolveTarget(targetPath)
  const isFile = async (reference: string) => {
    const absolute = resolveAssetPath(root, reference)
    return absolute ? stat(absolute).then((info) => info.isFile(), () => false) : false
  }
  const references = await Promise.all(collectAssetReferences(document).map(async (reference) => ({ reference, exists: await isFile(reference) })))
  return {
    document,
    wholeDocument,
    includedFlows,
    leftOut,
    root,
    assets: references.flatMap(({ reference, exists }) => (exists ? [assetName(reference)] : [])),
    missingAssets: references.flatMap(({ reference, exists }) => (exists ? [] : [reference])),
    hiddenFields: isReader ? listFieldsHiddenFromReaders(loaded) : [],
    unconfirmedImages: countUnconfirmedImages(loaded, document.meta.columns),
  }
}

type PayloadOptions = { title?: string } & ({ reader: ReaderPayload; checks?: undefined } | { reader?: undefined; checks?: ShownChecks })

export function toPayload(bundle: LoadedBundle, assetBase: string, options: PayloadOptions = {}): BundlePayload {
  const { title = bundle.document.meta.name, reader, checks } = options
  return { ok: true, document: bundle.document, assetBase, title, ...(reader ? { reader } : {}), ...(checks ? { checks } : {}) }
}
