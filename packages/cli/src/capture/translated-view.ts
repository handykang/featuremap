import { mergeLocaleFiles, type LocaleView, type MapSource, type ResolvedTarget } from '@featuremap/schema'
import { isObject, planDrafts, saveDraft, type JsonObject } from '../locale-drafts.js'
import type { CaptureTarget } from './plan.js'

export type TranslatedImage = Pick<LocaleView, 'image' | 'sameAsDefault' | 'checkedAt' | 'shot'>

const IMAGE_FIELDS = ['image', 'sameAsDefault', 'checkedAt', 'shot'] as const satisfies ReadonlyArray<keyof TranslatedImage>

export function findTranslatedView({ localeFiles }: MapSource, { cardId, column, language }: CaptureTarget): LocaleView | undefined {
  return mergeLocaleFiles(localeFiles).locales[language]?.cards?.[cardId]?.views?.[column]
}

function viewIn(content: JsonObject, { cardId, column }: CaptureTarget): JsonObject | undefined {
  const view = ['cards', cardId, 'views', column].reduce<unknown>((tree, key) => (isObject(tree) ? tree[key] : undefined), content)
  return isObject(view) ? view : undefined
}

function openView(content: JsonObject, { cardId, column }: CaptureTarget): JsonObject {
  return ['cards', cardId, 'views', column].reduce((tree, key) => (tree[key] ??= {}) as JsonObject, content)
}

export async function saveTranslatedImage(
  resolved: ResolvedTarget,
  { document, localeFiles }: MapSource,
  target: CaptureTarget,
  image: TranslatedImage,
): Promise<void> {
  const files = localeFiles.filter(({ language }) => language === target.language)
  const { drafts, places } = await planDrafts(resolved, target.language, document, files)
  const holders = drafts.filter(({ content }) => viewIn(content, target))
  const home = holders[0] ?? (await places.openFor({ path: ['cards', target.cardId, 'views', target.column, 'image'] }))
  for (const { content } of holders) for (const field of IMAGE_FIELDS) delete viewIn(content, target)?.[field]
  Object.assign(openView(home.content, target), image)
  for (const draft of drafts) await saveDraft(draft)
}
