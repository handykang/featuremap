import { stat } from 'node:fs/promises'
import path from 'node:path'
import {
  loadFeatureMap,
  resolveTarget,
  type FeatureMapDocument,
  type Flow,
  type ValidationIssue,
} from '@featuremap/schema'

export type BundlePayload =
  | { ok: true; document: FeatureMapDocument; assetBase: string; title: string }
  | { ok: false; issues: ValidationIssue[] }

export interface LoadedBundle {
  document: FeatureMapDocument
  root: string
  assets: string[]
  missingAssets: string[]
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

export function resolveAssetPath(root: string, reference: string): string | null {
  const absolute = path.resolve(root, reference.replace(/^\/+/, ''))
  const relative = path.relative(root, absolute)
  if (relative === '' || relative.startsWith('..') || path.isAbsolute(relative)) return null
  return absolute
}

export async function loadBundle(targetPath: string): Promise<LoadedBundle> {
  const document = await loadFeatureMap(targetPath)
  const { root } = await resolveTarget(targetPath)
  const assets: string[] = []
  const missingAssets: string[] = []
  for (const reference of collectAssetReferences(document)) {
    const absolute = resolveAssetPath(root, reference)
    const exists = absolute ? await stat(absolute).then((info) => info.isFile(), () => false) : false
    if (exists) assets.push(reference.replace(/^\/+/, ''))
    else missingAssets.push(reference)
  }
  return { document, root, assets, missingAssets }
}

export function toPayload(bundle: LoadedBundle, assetBase: string, title?: string): BundlePayload {
  return { ok: true, document: bundle.document, assetBase, title: title ?? bundle.document.meta.name }
}
