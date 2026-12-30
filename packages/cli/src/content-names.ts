import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import type { Card, FeatureMapDocument, Locale, View } from '@featuremap/schema'
import { assetName, resolveAssetPath, type LoadedBundle } from './bundle.js'

const HASH_LENGTH = 8

async function contentName(root: string, asset: string): Promise<string> {
  const file = resolveAssetPath(root, asset)
  if (!file) return asset
  const hash = createHash('sha256').update(await readFile(file)).digest('hex').slice(0, HASH_LENGTH)
  const { dir, name, ext } = path.posix.parse(asset)
  return path.posix.join(dir, `${name}-${hash}${ext}`)
}

function renameAssets(document: FeatureMapDocument, rename: (reference: string) => string): FeatureMapDocument {
  const renameView = (view: View | null) => (view?.image ? { ...view, image: rename(view.image) } : view)
  const renameCard = (card: Card): Card => ({
    ...card,
    views: Object.fromEntries(Object.entries(card.views ?? {}).map(([column, view]) => [column, renameView(view)])),
  })
  const renameTranslated = (locale: Locale): Locale => {
    if (!locale.cards) return locale
    const cards = Object.entries(locale.cards).map(([id, card]) => {
      if (!card.views) return [id, card]
      const views = Object.entries(card.views).map(([column, view]) => [column, view.image ? { ...view, image: rename(view.image) } : view])
      return [id, { ...card, views: Object.fromEntries(views) }]
    })
    return { ...locale, cards: Object.fromEntries(cards) }
  }
  return {
    ...document,
    flows: document.flows.map((flow) => ({ ...flow, cards: flow.cards.map(renameCard) })),
    ...(document.replays ? { replays: document.replays.map((replay) => ({ ...replay, video: rename(replay.video) })) } : {}),
    ...(document.locales
      ? { locales: Object.fromEntries(Object.entries(document.locales).map(([language, locale]) => [language, renameTranslated(locale)])) }
      : {}),
  }
}

export async function nameAssetsByContent(
  bundle: LoadedBundle,
): Promise<{ bundle: LoadedBundle; publishedNames: ReadonlyMap<string, string> }> {
  const publishedNames = new Map(
    await Promise.all(bundle.assets.map(async (asset) => [asset, await contentName(bundle.root, asset)] as const)),
  )
  const document = renameAssets(bundle.document, (reference) => publishedNames.get(assetName(reference)) ?? reference)
  return { bundle: { ...bundle, document }, publishedNames }
}
