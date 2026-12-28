import { stat } from 'node:fs/promises'
import path from 'node:path'
import {
  listFieldsHiddenFromReaders,
  loadFeatureMap,
  resolveTarget,
  toReaderDocument,
  type FeatureMapDocument,
  type Flow,
  type HiddenField,
  type ValidationIssue,
} from '@featuremap/schema'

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
  | { ok: true; document: FeatureMapDocument; assetBase: string; title: string; reader?: ReaderPayload }
  | { ok: false; issues: ValidationIssue[] }

export interface LoadedBundle {
  document: FeatureMapDocument
  root: string
  assets: string[]
  missingAssets: string[]
  hiddenFields: HiddenField[]
}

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

export function listLocalImages(flows: Iterable<Flow>): string[] {
  return [...flows].flatMap(({ cards }) =>
    cards.flatMap(({ views }) =>
      Object.values(views ?? {}).flatMap((view) => (view?.image && isLocalImage(view.image) ? [view.image] : [])),
    ),
  )
}

export function collectAssetReferences(document: FeatureMapDocument): string[] {
  const videos = (document.replays ?? []).map(({ video }) => video).filter(isLocalImage)
  return [...new Set([...listLocalImages(flowsOf(document)), ...videos])].sort()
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

export async function loadBundle(targetPath: string, isReader = false): Promise<LoadedBundle> {
  const loaded = await loadFeatureMap(targetPath)
  const document = isReader ? toReaderDocument(loaded) : loaded
  const { root } = await resolveTarget(targetPath)
  const assets: string[] = []
  const missingAssets: string[] = []
  for (const reference of collectAssetReferences(document)) {
    const absolute = resolveAssetPath(root, reference)
    const exists = absolute ? await stat(absolute).then((info) => info.isFile(), () => false) : false
    if (exists) assets.push(assetName(reference))
    else missingAssets.push(reference)
  }
  return { document, root, assets, missingAssets, hiddenFields: isReader ? listFieldsHiddenFromReaders(loaded) : [] }
}

export function toPayload(bundle: LoadedBundle, assetBase: string, options: { title?: string; reader?: ReaderPayload } = {}): BundlePayload {
  const { title = bundle.document.meta.name, reader } = options
  return { ok: true, document: bundle.document, assetBase, title, ...(reader ? { reader } : {}) }
}
