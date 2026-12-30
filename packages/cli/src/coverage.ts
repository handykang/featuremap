import { createHash } from 'node:crypto'
import { readFile, stat } from 'node:fs/promises'
import { isBlank, LANGUAGES, listLocaleViews, type Card, type FeatureMapDocument, type Language, type LocaleView } from '@featuremap/schema'
import { isLocalImage, resolveAssetPath } from './bundle.js'

const VERIFICATION_STATES = ['verified', 'unchecked', 'rejected', 'unknown'] as const
const COLUMN_STATES = ['captured', 'missing', 'notApplicable', 'unset'] as const

type ColumnState = (typeof COLUMN_STATES)[number]
type VerificationState = (typeof VERIFICATION_STATES)[number]
type CardState = 'guide' | 'notApplicable' | 'captured' | 'missing'

interface ImageUse {
  card: string
  column: string
  language?: Language
}

interface ImageReference extends ImageUse {
  image: string
  verification: VerificationState
}

interface ImageFile {
  path: string
  hash: string
}

type FindImageFile = (image: string) => ImageFile | null

interface LanguageCoverage {
  language: Language
  screens: number
  own: number
  sameAsDefault: number
  missing: ImageUse[]
  verification: Record<VerificationState, number>
}

export interface Coverage {
  cards: {
    total: number
    screens: number
    captured: number
    rate: number | null
    guide: number
    notApplicable: number
    unclassified: number
  }
  columns: Array<{ key: string } & Record<ColumnState, number>>
  images: {
    references: number
    files: number
    distinct: number
    external: number
    reused: Array<{ image: string; uses: ImageUse[] }>
    missingFiles: Array<ImageUse & { image: string }>
  }
  verification: Record<VerificationState, number>
  languages?: LanguageCoverage[]
  missing: Array<{ flow: string; card: string; title: string; columns: string[]; isUnclassified: boolean }>
}

function countByState<S extends string>(states: readonly S[], found: readonly S[]): Record<S, number> {
  return Object.fromEntries(states.map((state) => [state, found.filter((each) => each === state).length])) as Record<S, number>
}

function listImageReferences(cards: readonly Card[]): ImageReference[] {
  return cards.flatMap(({ id, views }) =>
    Object.entries(views ?? {}).flatMap(([column, view]) =>
      view?.image ? [{ card: id, column, image: view.image, verification: view.shot?.verification ?? 'unknown' }] : [],
    ),
  )
}

interface TranslatedView extends ImageUse {
  language: Language
  view: LocaleView
}

function listTranslatedViews({ locales }: FeatureMapDocument): TranslatedView[] {
  return LANGUAGES.flatMap((language) => {
    const locale = locales?.[language]
    return locale ? listLocaleViews(locale).map((view) => ({ ...view, language })) : []
  })
}

const hasOwnImage = ({ view }: TranslatedView) => !isBlank(view.image)
const hasImageRecord = (translated: TranslatedView) => hasOwnImage(translated) || translated.view.sameAsDefault === true

function measureLanguage(
  language: Language,
  translated: readonly TranslatedView[],
  shown: readonly ImageReference[],
  isAvailable: (image: string) => boolean,
): LanguageCoverage[] {
  const inLanguage = translated.filter((each) => each.language === language)
  const columns = new Set(inLanguage.filter(hasImageRecord).map(({ column }) => column))
  const places = shown.filter(({ column }) => columns.has(column))
  if (places.length === 0) return []
  const viewOf = ({ card, column }: ImageUse) => inLanguage.find((each) => each.card === card && each.column === column)?.view
  const isOwn = (place: ImageUse) => {
    const image = viewOf(place)?.image
    return Boolean(image) && isAvailable(image!)
  }
  const own = places.filter(isOwn)
  const same = places.filter((place) => !viewOf(place)?.image && viewOf(place)?.sameAsDefault)
  return [
    {
      language,
      screens: places.length,
      own: own.length,
      sameAsDefault: same.length,
      missing: places.filter((place) => !own.includes(place) && !same.includes(place)).map(({ card, column }) => ({ card, column })),
      verification: countByState(VERIFICATION_STATES, own.map((place) => viewOf(place)?.shot?.verification ?? 'unknown')),
    },
  ]
}

async function readImageFile(root: string, image: string): Promise<ImageFile | null> {
  const path = resolveAssetPath(root, image)
  const isFile = path !== null && (await stat(path).then((info) => info.isFile(), () => false))
  if (!isFile) return null
  return { path, hash: createHash('sha256').update(await readFile(path)).digest('hex') }
}

async function readImageFiles(root: string, images: Iterable<string>): Promise<FindImageFile> {
  const files = new Map<string, ImageFile | null>()
  for (const image of new Set(images)) files.set(image, await readImageFile(root, image))
  return (image) => files.get(image) ?? null
}

function columnStateOf(card: Card, column: string, isAvailable: (image: string) => boolean): ColumnState {
  const view = card.views?.[column]
  if (view === undefined) return 'unset'
  if (view === null) return 'notApplicable'
  if (view.image) return isAvailable(view.image) ? 'captured' : 'missing'
  return card.kind === 'guide' ? 'notApplicable' : 'missing'
}

function cardStateOf(card: Card, columnStates: readonly ColumnState[]): CardState {
  if (card.kind === 'guide') return 'guide'
  if (columnStates.every((state) => state === 'notApplicable')) return 'notApplicable'
  return columnStates.includes('captured') ? 'captured' : 'missing'
}

function isUnclassified({ kind, views }: Card): boolean {
  return kind === undefined && Object.keys(views ?? {}).length === 0
}

function measureImages(references: readonly ImageReference[], findFile: FindImageFile): Coverage['images'] {
  const local = references.filter(({ image }) => isLocalImage(image))
  const usesByPath = new Map<string, { image: string; uses: ImageUse[] }>()
  const hashes = new Set<string>()
  const missingFiles: Coverage['images']['missingFiles'] = []
  for (const { card, column, image } of local) {
    const file = findFile(image)
    if (!file) {
      missingFiles.push({ card, column, image })
      continue
    }
    hashes.add(file.hash)
    const known = usesByPath.get(file.path) ?? { image, uses: [] }
    usesByPath.set(file.path, { ...known, uses: [...known.uses, { card, column }] })
  }
  return {
    references: references.length,
    files: usesByPath.size,
    distinct: hashes.size,
    external: references.length - local.length,
    reused: [...usesByPath.values()].filter(({ uses }) => uses.length > 1),
    missingFiles,
  }
}

function withTranslatedFiles(images: Coverage['images'], missing: Coverage['images']['missingFiles']): Coverage['images'] {
  return { ...images, missingFiles: [...images.missingFiles, ...missing] }
}

function roundedShare(captured: number, screens: number, whole: number): number {
  const highest = captured === screens ? whole : whole - 1
  return Math.min(highest, Math.round((captured / screens) * whole))
}

export async function measureCoverage(document: FeatureMapDocument, root: string): Promise<Coverage> {
  const { meta, flows } = document
  const translated = listTranslatedViews(document)
  const translatedImages = translated.filter(hasOwnImage).map(({ card, column, language, view }) => ({ card, column, language, image: view.image! }))
  const references = listImageReferences(flows.flatMap(({ cards }) => cards))
  const findFile = await readImageFiles(root, [...references, ...translatedImages].map(({ image }) => image).filter(isLocalImage))
  const isAvailable = (image: string) => !isLocalImage(image) || findFile(image) !== null
  const columnKeys = meta.columns.map(({ key }) => key)
  const stateIn = (card: Card, column: string) => columnStateOf(card, column, isAvailable)

  const measured = flows.flatMap((flow) =>
    flow.cards.map((card) => ({
      flow: flow.id,
      card,
      state: cardStateOf(card, columnKeys.map((column) => stateIn(card, column))),
    })),
  )
  const available = references.filter(({ image }) => isAvailable(image))
  const languages = LANGUAGES.flatMap((language) => measureLanguage(language, translated, available, isAvailable))
  const count = (state: CardState) => measured.filter((each) => each.state === state).length
  const missing = measured.filter(({ state }) => state === 'missing')
  const captured = count('captured')
  const screens = captured + missing.length

  return {
    cards: {
      total: measured.length,
      screens,
      captured,
      rate: screens === 0 ? null : roundedShare(captured, screens, 1000) / 1000,
      guide: count('guide'),
      notApplicable: count('notApplicable'),
      unclassified: missing.filter(({ card }) => isUnclassified(card)).length,
    },
    columns: columnKeys.map((key) => ({
      key,
      ...countByState(COLUMN_STATES, measured.map(({ card }) => stateIn(card, key))),
    })),
    images: withTranslatedFiles(measureImages(references, findFile), translatedImages.filter(({ image }) => !isAvailable(image))),
    verification: countByState(VERIFICATION_STATES, references.map(({ verification }) => verification)),
    ...(languages.length > 0 ? { languages } : {}),
    missing: missing.map(({ flow, card }) => ({
      flow,
      card: card.id,
      title: card.title,
      columns: columnKeys.filter((column) => stateIn(card, column) === 'missing'),
      isUnclassified: isUnclassified(card),
    })),
  }
}

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`
}

function percentOf({ captured, screens }: Coverage['cards']): string {
  return screens === 0 ? '' : ` (${roundedShare(captured, screens, 100)}%)`
}

function joinParts(parts: ReadonlyArray<string | false>): string {
  return parts.filter(Boolean).join(' · ')
}

function listSection(heading: string, lines: readonly string[]): string[] {
  return lines.length === 0 ? [] : [`${heading}: ${lines.length}`, ...lines.map((line) => `  ${line}`)]
}

function formatMissingScreen({ flow, card, title, columns, isUnclassified }: Coverage['missing'][number]): string {
  const columnNote = columns.length > 0 && `(${columns.join(', ')})`
  const kindNote = isUnclassified && '(no views, no kind)'
  return [flow, card, title, columnNote, kindNote].filter(Boolean).join('  ')
}

function formatLanguage({ language, screens, own, sameAsDefault, missing }: LanguageCoverage): string[] {
  const summary = joinParts([
    `${language} images: ${own + sameAsDefault}/${screens}`,
    sameAsDefault > 0 && `${sameAsDefault} the same as the default`,
  ])
  return [summary, ...listSection(`shown with the default image in ${language}`, missing.map(({ card, column }) => `${card}  ${column}`))]
}

export function formatCoverage({ cards, columns, images, languages = [], missing }: Coverage, { columns: labels }: FeatureMapDocument['meta']): string {
  const labelOf = new Map(labels.map(({ key, label }) => [key, label]))
  const lines = [
    joinParts([
      `screens: ${cards.captured}/${cards.screens} captured${percentOf(cards)}`,
      cards.guide > 0 && plural(cards.guide, 'guide card'),
      cards.notApplicable > 0 && `${plural(cards.notApplicable, 'card')} with no screen in any column`,
    ]),
    `columns: ${joinParts(columns.map(({ key, captured, missing }) => `${labelOf.get(key)} ${captured}/${captured + missing}`))}`,
    joinParts([
      `images: ${plural(images.files, 'file')} used in ${plural(images.references - images.external - images.missingFiles.filter(({ language }) => !language).length, 'place')}, ${images.distinct} with different content`,
      images.reused.length > 0 && `${plural(images.reused.length, 'file')} used more than once`,
      images.external > 0 && `${images.external} at an external address`,
    ]),
    ...listSection(
      'places whose image file is missing',
      images.missingFiles.map(({ card, column, language, image }) => [card, column, language, image].filter(Boolean).join('  ')),
    ),
    ...languages.flatMap(formatLanguage),
    ...listSection('screens not captured', missing.map(formatMissingScreen)),
    ...(cards.unclassified > 0
      ? [`${plural(cards.unclassified, 'card')} with no views and no kind: set "kind" to "guide" if the card has no screen, or to "screen" if it is not captured yet`]
      : []),
  ]
  return `${lines.join('\n')}\n`
}
