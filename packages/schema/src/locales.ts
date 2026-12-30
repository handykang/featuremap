import type { ValidationIssue } from './errors.js'
import type { FeatureMapDiff, FieldChanges } from './diff.js'
import {
  LangSchema,
  TEXT_CONDITION_FIELDS,
  type Card,
  type Edge,
  type FeatureMapDocument,
  type Flow,
  type Language,
  type Locale,
  type LocaleView,
  type Locales,
  type VersionEntry,
  type View,
} from './schema.js'

export const LANGUAGES: readonly Language[] = LangSchema.options

export type MapText = string | readonly string[]
export type TextPath = readonly string[]

export interface LocalizedEdge extends Edge {
  sourceLabel?: string
}

interface TextVisitor {
  text: <T extends string | string[]>(path: TextPath, original: T) => T
  image: (path: TextPath, original: string) => ImageRecord | null
}

const IMAGE_RECORD_FIELDS = ['sameAsDefault', 'checkedAt', 'shot'] as const

export type ImageRecord = { image: string } & Pick<LocaleView, 'checkedAt' | 'shot'>

type LocaleTree = { [key: string]: LocaleTree | string | string[] }

function isTree(value: unknown): value is LocaleTree {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function isBlank(text: MapText | undefined): boolean {
  if (text === undefined) return true
  return typeof text === 'string' ? text.trim() === '' : text.every((part) => part.trim() === '')
}

export function isSameText(a: MapText | undefined, b: MapText | undefined): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

export function readText(locale: object, path: TextPath): MapText | undefined {
  let current: unknown = locale
  for (const key of path) {
    if (!isTree(current) || !Object.hasOwn(current, key)) return undefined
    current = current[key]
  }
  return typeof current === 'string' || Array.isArray(current) ? current : undefined
}

export function writeText(locale: object, path: TextPath, text: MapText): void {
  let current = locale as LocaleTree
  for (const key of path.slice(0, -1)) {
    if (!Object.hasOwn(current, key)) current[key] = {}
    current = current[key] as LocaleTree
  }
  current[path.at(-1)!] = typeof text === 'string' ? text : [...text]
}

export function describeTextPath(path: TextPath): string {
  return path.reduce((name, key) => {
    const isPlain = /^[\p{L}\p{N}_-]+$/u.test(key)
    if (!isPlain) return `${name}['${key.replace(/[\\']/g, '\\$&')}']`
    return name === '' ? key : `${name}.${key}`
  }, '')
}

function mapFields<T extends object>(value: T, fields: readonly (keyof T & string)[], path: TextPath, { text }: TextVisitor): T {
  const changed = fields.flatMap((field) => {
    const original = value[field] as string | string[] | undefined
    return original === undefined || isBlank(original) ? [] : [[field, text([...path, field], original)] as const]
  })
  return { ...value, ...Object.fromEntries(changed) }
}

function mapView(view: View, path: TextPath, visitor: TextVisitor): View {
  const { image } = view
  const mapped = mapFields(view, ['note', 'text'], path, visitor)
  if (!image) return mapped
  const own = visitor.image([...path, 'image'], image)
  if (!own || own.image === image) return mapped
  const { shot: _shotOfDefaultImage, checkedAt: _checkOfDefaultImage, ...rest } = mapped
  return { ...rest, ...own }
}

function mapCard(card: Card, visitor: TextVisitor): Card {
  const path = ['cards', card.id]
  return {
    ...mapFields(card, ['title', 'subtitle', 'note', 'keywords'], path, visitor),
    ...(card.agent ? { agent: mapFields(card.agent, ['guards'], [...path, 'agent'], visitor) } : {}),
    ...(card.conditions ? { conditions: mapFields(card.conditions, TEXT_CONDITION_FIELDS, [...path, 'conditions'], visitor) } : {}),
    ...(card.views
      ? {
          views: Object.fromEntries(
            Object.entries(card.views).map(([column, view]) => [column, view && mapView(view, [...path, 'views', column], visitor)]),
          ),
        }
      : {}),
  }
}

function mapEdge(edge: Edge, flowId: string, { text }: TextVisitor): LocalizedEdge {
  const { from, to, label } = edge
  if (label === undefined || isBlank(label)) return edge
  const shown = text(['flows', flowId, 'edges', from, to, label], label)
  return shown === label ? edge : { ...edge, label: shown, sourceLabel: label }
}

function mapFlow(flow: Flow, visitor: TextVisitor): Flow {
  const { group } = flow
  return {
    ...mapFields(flow, ['title', 'subtitle'], ['flows', flow.id], visitor),
    ...(group === undefined || isBlank(group) ? {} : { group: visitor.text(['groups', group], group) }),
    cards: flow.cards.map((card) => mapCard(card, visitor)),
    ...(flow.uses ? { uses: flow.uses.map((use) => mapFields(use, ['subtitle'], ['flows', flow.id, 'uses', use.id], visitor)) } : {}),
    edges: flow.edges.map((edge) => mapEdge(edge, flow.id, visitor)),
  }
}

function mapDocument(document: FeatureMapDocument, visitor: TextVisitor): FeatureMapDocument {
  const { meta, versions, flows, replays, stories } = document
  return {
    ...document,
    meta: {
      ...mapFields(meta, ['name'], ['meta'], visitor),
      columns: meta.columns.map((column) => mapFields(column, ['label', 'short'], ['meta', 'columns', column.key], visitor)),
      audiences: Object.fromEntries(
        Object.entries(meta.audiences).map(([key, audience]) => [key, mapFields(audience, ['label'], ['meta', 'audiences', key], visitor)]),
      ),
    },
    versions: versions.map((entry) => mapFields(entry, ['title', 'summary'], ['versions', entry.version], visitor)),
    flows: flows.map((flow) => mapFlow(flow, visitor)),
    ...(replays
      ? {
          replays: replays.map((replay) => ({
            ...mapFields(replay, ['title'], ['replays', replay.id], visitor),
            steps: replay.steps.map((step) => ({ ...step, title: visitor.text(['replays', replay.id, 'steps', step.card, step.title], step.title) })),
          })),
        }
      : {}),
    ...(stories ? { stories: stories.map((story) => mapFields(story, ['title', 'subtitle'], ['stories', story.id], visitor)) } : {}),
  }
}

export interface OriginalText {
  path: TextPath
  name: string
  text: MapText
  kind: 'text' | 'image'
}

const keyOf = (path: TextPath): string => JSON.stringify(path)

export function listOriginals(document: FeatureMapDocument): ReadonlyMap<string, OriginalText> {
  const originals = new Map<string, OriginalText>()
  const collect =
    (kind: OriginalText['kind']) =>
    <T extends MapText>(path: TextPath, text: T): T => {
      originals.set(keyOf(path), { path, name: describeTextPath(path), text, kind })
      return text
    }
  const collectImage = collect('image')
  mapDocument(document, { text: collect('text'), image: (path, image) => ({ image: collectImage(path, image) }) })
  return originals
}

export function isKeyedByText([kind, , part]: TextPath): boolean {
  return kind === 'groups' || part === 'edges' || part === 'steps'
}

function isImageRecordField(path: TextPath): boolean {
  const [kind, , part, , field] = path
  return path.length === 5 && kind === 'cards' && part === 'views' && IMAGE_RECORD_FIELDS.some((name) => name === field)
}

export interface LocaleImage {
  card: string
  column: string
  view: LocaleView
}

export function listLocaleViews({ cards = {} }: Locale): LocaleImage[] {
  return Object.entries(cards).flatMap(([card, { views = {} }]) => Object.entries(views).map(([column, view]) => ({ card, column, view })))
}

const imagePath = ({ card, column }: Pick<LocaleImage, 'card' | 'column'>): TextPath => ['cards', card, 'views', column, 'image']

function openView(locale: Locale, card: string, column: string): LocaleView {
  const views = ((locale.cards ??= {})[card] ??= {}).views ?? {}
  locale.cards[card]!.views = views
  return (views[column] ??= {})
}

function copyImageRecord({ card, column, view }: LocaleImage, target: Locale): void {
  const record = Object.fromEntries(IMAGE_RECORD_FIELDS.flatMap((field) => (view[field] === undefined ? [] : [[field, view[field]]])))
  if (Object.keys(record).length > 0) Object.assign(openView(target, card, column), record)
}

export function withoutImageRecords(locales: Locales | undefined): Locales | undefined {
  if (!locales) return undefined
  const strip = (locale: Locale): Locale => {
    const stripped = structuredClone(locale)
    for (const { view } of listLocaleViews(stripped)) for (const field of IMAGE_RECORD_FIELDS) delete view[field]
    return stripped
  }
  return Object.fromEntries(Object.entries(locales).map(([language, locale]) => [language, strip(locale)]))
}

export interface Translation {
  path: TextPath
  text: MapText
}

export function listEntries({ source: _source, ...content }: Locale): Translation[] {
  const walk = (tree: LocaleTree, path: TextPath): Translation[] =>
    Object.entries(tree).flatMap(([key, value]) => {
      if (isImageRecordField([...path, key])) return []
      return isTree(value) ? walk(value, [...path, key]) : [{ path: [...path, key], text: value }]
    })
  return walk(content as LocaleTree, [])
}

export function listTranslations(locale: Locale): Translation[] {
  return listEntries(locale).filter(({ text }) => !isBlank(text))
}

export function withTranslations(document: FeatureMapDocument, locales: Locales | undefined): FeatureMapDocument {
  const { locales: _replaced, ...untranslated } = document
  if (!locales) return untranslated
  const originals = listOriginals(untranslated)
  const kept = LANGUAGES.flatMap((language): Array<[Language, Locale]> => {
    const locale = locales[language]
    if (!locale || language === document.meta.lang) return []
    const found = [...originals.values()].flatMap(({ path }) => {
      const text = readText(locale, path)
      return text === undefined || isBlank(text) ? [] : [{ path, text }]
    })
    if (found.length === 0) return []
    const shown: Locale = {}
    for (const { path, text } of found) writeText(shown, path, text)
    for (const image of listLocaleViews(locale)) if (originals.has(keyOf(imagePath(image)))) copyImageRecord(image, shown)
    return [[language, shown]]
  })
  return kept.length > 0 ? { ...untranslated, locales: Object.fromEntries(kept) } : untranslated
}

export function listMapLanguages({ meta, locales, ...rest }: FeatureMapDocument): Language[] {
  if (!locales) return [meta.lang]
  const translated = withTranslations({ meta, ...rest }, locales).locales ?? {}
  return [meta.lang, ...LANGUAGES.filter((language) => language !== meta.lang && translated[language])]
}

export interface LocalizedMap {
  document: FeatureMapDocument
  untranslated: ReadonlySet<string>
}

function losesGuard(path: TextPath, translated: MapText, original: MapText): boolean {
  return path.at(-1) === 'guards' && (translated.length !== original.length || [translated].flat().some((guard) => isBlank(guard as string)))
}

const NOTHING_UNTRANSLATED: ReadonlySet<string> = new Set()

export function localizeMap(document: FeatureMapDocument, language: Language): LocalizedMap {
  const locale = document.locales?.[language]
  if (!locale || language === document.meta.lang) return { document, untranslated: NOTHING_UNTRANSLATED }
  const { locales: _locales, ...content } = document
  const originals = listOriginals(content)
  const untranslated = new Set<string>()
  const translated = new Set<string>()

  const translate = <T extends MapText>(path: TextPath, original: T): T => {
    const isCurrent = isSameText(originals.get(keyOf(path))?.text, original)
    const text = isCurrent ? readText(locale, path) : undefined
    const isTranslated = text !== undefined && !isBlank(text) && typeof text === typeof original && !losesGuard(path, text, original)
    const shown = isTranslated ? (text as T) : original
    for (const part of [shown].flat()) (isTranslated ? translated : untranslated).add(part as string)
    return shown
  }
  const visitor: TextVisitor = {
    text: translate,
    image: (path, original) => {
      const isCurrent = originals.get(keyOf(path))?.text === original
      const [, card = '', , column = ''] = path
      const view = isCurrent ? locale.cards?.[card]?.views?.[column] : undefined
      if (!view?.image || isBlank(view.image)) return null
      const { image, checkedAt, shot } = view
      return { image, ...(checkedAt === undefined ? {} : { checkedAt }), ...(shot === undefined ? {} : { shot }) }
    },
  }
  const localizeVersion = (entry: VersionEntry): VersionEntry =>
    typeof entry.snapshot === 'object' ? { ...entry, snapshot: { flows: entry.snapshot.flows.map((flow) => mapFlow(flow, visitor)) } } : entry

  const shown = mapDocument(content, visitor)
  const localized = { ...shown, meta: { ...shown.meta, lang: language }, versions: shown.versions.map(localizeVersion) }
  return { document: localized, untranslated: new Set([...untranslated].filter((text) => !translated.has(text))) }
}

function findUnknownTarget(path: TextPath, { meta, flows, stories = [], replays = [], versions }: FeatureMapDocument): { path: TextPath; message: string } | null {
  const [kind, id = '', part = '', key = '', target = ''] = path
  const unknown = (length: number, message: string) => ({ path: path.slice(0, length), message })
  const hasColumn = (column: string) => meta.columns.some((candidate) => candidate.key === column)
  switch (kind) {
    case 'meta':
      if (id === 'columns' && !hasColumn(part)) return unknown(3, `column "${part}" is not a key of meta.columns`)
      if (id === 'audiences' && !Object.hasOwn(meta.audiences, part)) return unknown(3, `audience "${part}" is not a key of meta.audiences`)
      return null
    case 'flows': {
      const flow = flows.find((candidate) => candidate.id === id)
      if (!flow) return unknown(2, `flow "${id}" does not exist`)
      if (part === 'uses' && !flow.uses?.some((use) => use.id === key)) return unknown(4, `"${key}" is not in uses of this flow`)
      const isKnownEdge = part !== 'edges' || flow.edges.some(({ from, to }) => from === key && to === target)
      return isKnownEdge ? null : unknown(5, `no edge goes from "${key}" to "${target}" in this flow`)
    }
    case 'cards': {
      const card = flows.flatMap(({ cards }) => cards).find((candidate) => candidate.id === id)
      if (!card) return unknown(2, `card "${id}" does not exist in any flow`)
      if (part !== 'views') return null
      if (!hasColumn(key)) return unknown(4, `column "${key}" is not a key of meta.columns`)
      const needsDefaultImage = target === 'image' && !card.views?.[key]?.image
      return needsDefaultImage ? unknown(5, 'the card has no default image in this column') : null
    }
    case 'stories':
      return stories.some((story) => story.id === id) ? null : unknown(2, `story "${id}" does not exist`)
    case 'replays': {
      const replay = replays.find((candidate) => candidate.id === id)
      if (!replay) return unknown(2, `replay "${id}" does not exist`)
      const isKnownStep = part !== 'steps' || replay.steps.some(({ card }) => card === key)
      return isKnownStep ? null : unknown(4, `no step of this replay shows card "${key}"`)
    }
    case 'versions':
      return versions.some(({ version }) => version === id) ? null : unknown(2, `version "${id}" is not listed in versions[]`)
    default:
      return null
  }
}

function checkImageRecord(image: LocaleImage, document: FeatureMapDocument): { path: TextPath; message: string }[] {
  const { view } = image
  const recorded = IMAGE_RECORD_FIELDS.filter((field) => view[field] !== undefined)
  if (recorded.length === 0) return []
  const path = imagePath(image)
  const at = (field: string) => [...path.slice(0, -1), field]
  const unknown = findUnknownTarget(path, document)
  if (unknown) return [unknown]
  const hasImage = !isBlank(view.image)
  if (hasImage && view.sameAsDefault) return [{ path: at('sameAsDefault'), message: 'this language has its own image here, so remove one of the two' }]
  const withoutImage = hasImage ? [] : recorded.filter((field) => field === 'shot' || (field === 'checkedAt' && !view.sameAsDefault))
  return withoutImage.map((field) => ({ path: at(field), message: 'describes the image of this language, but there is no image' }))
}

export function validateLocale(locale: Locale, document: FeatureMapDocument): ValidationIssue[] {
  const issues = [
    ...listTranslations(locale).flatMap(({ path }) => findUnknownTarget(path, document) ?? []),
    ...listLocaleViews(locale).flatMap((image) => checkImageRecord(image, document)),
  ]
  return [...new Map(issues.map(({ path, message }) => [keyOf(path), { path: describeTextPath(path), message }])).values()]
}

export function describeDefaultLanguage(language: Language): string {
  return `"${language}" is the default language of the map (meta.lang), so its text stays in the map itself`
}

export function validateLocales(document: FeatureMapDocument): ValidationIssue[] {
  return LANGUAGES.flatMap((language) => {
    const locale = document.locales?.[language]
    if (!locale) return []
    if (language === document.meta.lang) return [{ path: `locales.${language}`, message: describeDefaultLanguage(language) }]
    return validateLocale(locale, document).map(({ path, message }) => ({ path: `locales.${language}.${path}`, message }))
  })
}

export interface TranslatedFile {
  language: Language
  file: string
  content: Locale
}

export function mergeLocaleFiles(files: readonly TranslatedFile[]): { locales: Locales; issues: ValidationIssue[] } {
  const locales: Locales = {}
  const issues: ValidationIssue[] = []
  const owners = new Map<string, string>()
  for (const { language, file, content } of files) {
    const merged = (locales[language] ??= {})
    for (const { path, text } of listEntries(content)) {
      const earlier = readText(merged, path)
      if (isBlank(text) && earlier !== undefined) continue
      const name = describeTextPath(path)
      const key = `${language} ${name}`
      if (earlier !== undefined && !isBlank(earlier)) {
        issues.push({ path: name, message: `already translated in ${owners.get(key)}`, file })
        continue
      }
      owners.set(key, file)
      writeText(merged, path, text)
    }
    for (const image of listLocaleViews(content)) copyImageRecord(image, merged)
    if (content.source) merged.source = { ...merged.source, ...content.source }
  }
  return { locales, issues }
}

interface ShownVersions {
  before: readonly Flow[]
  after: readonly Flow[]
}

function withShownValues(changes: FieldChanges | undefined, fields: readonly string[], before: object | undefined, after: object | undefined): FieldChanges | undefined {
  if (!changes) return undefined
  const valueOf = (shown: object | undefined, field: string) => (shown as Record<string, unknown> | undefined)?.[field]
  return Object.fromEntries(
    Object.entries(changes).map(([field, change]) => [
      field,
      fields.includes(field) ? { before: valueOf(before, field), after: valueOf(after, field) } : change,
    ]),
  )
}

export function localizeDiff(diff: FeatureMapDiff, original: ShownVersions, shown: ShownVersions): FeatureMapDiff {
  const flowIn = (flows: readonly Flow[], id: string) => flows.find((flow) => flow.id === id)
  const showEdge = (edge: Edge | undefined, side: keyof ShownVersions, flowId: string): Edge | undefined => {
    const index = edge ? (flowIn(original[side], flowId)?.edges.indexOf(edge) ?? -1) : -1
    return flowIn(shown[side], flowId)?.edges[index] ?? edge
  }
  const showView = (view: View | null | undefined, shownView: View | null | undefined): View | null | undefined => {
    if (!view || !shownView) return view
    const { image, note, text } = shownView
    const words = { image, note, text }
    return { ...view, ...Object.fromEntries(Object.entries(words).filter(([, value]) => value !== undefined)) }
  }
  return {
    ...diff,
    flows: diff.flows.map((flow) => {
      const [flowBefore, flowAfter] = [flowIn(shown.before, flow.id), flowIn(shown.after, flow.id)]
      const cards = flow.cards.map((change) => {
        const before = flowBefore?.cards.find(({ id }) => id === change.id)
        const after = flowAfter?.cards.find(({ id }) => id === change.id)
        const latest = after ?? before
        const fields = withShownValues(change.fields, ['title', 'subtitle', 'note', 'keywords'], before, after)
        const conditions = withShownValues(change.conditions, TEXT_CONDITION_FIELDS, before?.conditions, after?.conditions)
        const agent = withShownValues(change.agent, ['guards'], before?.agent, after?.agent)
        const views =
          change.views &&
          Object.fromEntries(
            Object.entries(change.views).map(([column, view]) => [
              column,
              { before: showView(view.before, before?.views?.[column]), after: showView(view.after, after?.views?.[column]) },
            ]),
          )
        return {
          ...change,
          title: latest?.title ?? change.title,
          ...(change.card && latest ? { card: latest } : {}),
          ...(fields ? { fields } : {}),
          ...(conditions ? { conditions } : {}),
          ...(agent ? { agent } : {}),
          ...(views ? { views } : {}),
        }
      })
      const edges = flow.edges.map((change) => {
        const before = showEdge(change.before, 'before', flow.id)
        const after = showEdge(change.after, 'after', flow.id)
        const label = (after ?? before)?.label
        return { ...change, ...(label !== undefined ? { label } : {}), ...(before ? { before } : {}), ...(after ? { after } : {}) }
      })
      const uses = flow.uses?.map((change) => {
        const before = flowBefore?.uses?.find(({ id }) => id === change.id)
        const after = flowAfter?.uses?.find(({ id }) => id === change.id)
        const fields = withShownValues(change.fields, ['subtitle'], before, after)
        return { ...change, ...(fields ? { fields } : {}), ...(change.before && before ? { before } : {}), ...(change.after && after ? { after } : {}) }
      })
      const fields = withShownValues(flow.fields, ['title', 'subtitle', 'group'], flowBefore, flowAfter)
      return { ...flow, title: (flowAfter ?? flowBefore)?.title ?? flow.title, ...(fields ? { fields } : {}), cards, ...(uses ? { uses } : {}), edges }
    }),
  }
}
