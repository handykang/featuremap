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

export function collectImageReferences(document: FeatureMapDocument): string[] {
  const found = new Set<string>()
  for (const flow of flowsOf(document)) {
    for (const card of flow.cards) {
      for (const view of Object.values(card.views ?? {})) {
        if (view?.image && !EXTERNAL_URL.test(view.image)) found.add(view.image)
      }
    }
  }
  return [...found].sort()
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
  for (const reference of collectImageReferences(document)) {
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
