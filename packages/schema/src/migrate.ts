import { FeatureMapValidationError } from './errors.js'
import {
  SCHEMA_VERSION,
  VersionLabelSchema,
  type Card,
  type Conditions,
  type Edge,
  type FeatureMapDocument,
  type Flow,
  type Meta,
  type View,
} from './schema.js'
import { parseFeatureMap } from './validate.js'

export const DEFAULT_MIGRATED_VERSION = '1.0.0'

export interface MigrationOptions {
  version?: string
}

export interface MigrationReport {
  flows: number
  cards: number
  edges: number
  reviewNotes: string[]
}

export interface MigrationResult {
  document: FeatureMapDocument
  report: MigrationReport
}

type Raw = Record<string, unknown>

const ACCESS_TO_CONDITIONS = [
  ['state', 'when'],
  ['from', 'where'],
  ['task', 'what'],
  ['blocked', 'ifBlocked'],
] as const

const MIGRATED_META_KEYS = new Set([
  'title',
  'lang',
  'frame',
  'columns',
  'surfaces',
  'audiences',
  'staleAfterDays',
])

const MIGRATED_CARD_KEYS = new Set([
  'id',
  'title',
  'code',
  'sub',
  'note',
  'keywords',
  'surface',
  'position',
  'access',
])

const MIGRATED_VIEW_KEYS = new Set(['image', 'checkedAt', 'path', 'node', 'note', 'text'])

function isRecord(value: unknown): value is Raw {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function asRecordList(value: unknown): Raw[] {
  return Array.isArray(value) ? value.filter(isRecord) : []
}

function nonEmptyString(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined
}

function omitUndefined<T extends object>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined)) as T
}

class ReviewNotes {
  readonly #notes: string[] = []

  add(note: string): void {
    if (!this.#notes.includes(note)) this.#notes.push(note)
  }

  toArray(): string[] {
    return [...this.#notes]
  }
}

function migrateColumns(rawColumns: unknown): Meta['columns'] {
  return asRecordList(rawColumns).map((column) =>
    omitUndefined({
      key: String(column.key ?? ''),
      label: String(column.label ?? ''),
      short: nonEmptyString(column.short),
      kind: column.kind as Meta['columns'][number]['kind'],
      frame: column.frame as Meta['columns'][number]['frame'],
    }),
  )
}

function migrateAudiences(rawAudiences: unknown): Meta['audiences'] {
  if (!isRecord(rawAudiences)) return {}
  const audiences: Meta['audiences'] = {}
  for (const [key, value] of Object.entries(rawAudiences)) {
    const audience = isRecord(value) ? value : {}
    audiences[key] = omitUndefined({
      label: nonEmptyString(audience.label) ?? key,
      tone: audience.tone as Meta['audiences'][string]['tone'],
    })
  }
  return audiences
}

function migrateMeta(rawMeta: Raw, currentVersion: string, notes: ReviewNotes): Meta {
  for (const key of Object.keys(rawMeta)) {
    if (!MIGRATED_META_KEYS.has(key)) {
      notes.add(`meta.${key} has no featuremap equivalent and was dropped; re-check it`)
    }
  }
  return omitUndefined({
    name: String(rawMeta.title ?? ''),
    lang: (rawMeta.lang ?? 'en') as Meta['lang'],
    frame: rawMeta.frame as Meta['frame'],
    currentVersion,
    columns: migrateColumns(rawMeta.columns),
    surfaces: Array.isArray(rawMeta.surfaces) ? (rawMeta.surfaces as string[]) : undefined,
    audiences: migrateAudiences(rawMeta.audiences),
    staleAfterDays: typeof rawMeta.staleAfterDays === 'number' ? rawMeta.staleAfterDays : 30,
  })
}

export function accessToConditions(access: unknown): Conditions | undefined {
  if (!isRecord(access)) return undefined
  const who = typeof access.who === 'string' ? [access.who] : Array.isArray(access.who) ? (access.who as string[]) : undefined
  const conditions: Conditions = omitUndefined({
    who,
    ...Object.fromEntries(
      ACCESS_TO_CONDITIONS.map(([from, to]) => [to, nonEmptyString(access[from])] as const),
    ),
  })
  return Object.keys(conditions).length > 0 ? conditions : undefined
}

function migrateView(cardLabel: string, columnKey: string, raw: Raw, notes: ReviewNotes): View {
  for (const key of Object.keys(raw)) {
    if (!MIGRATED_VIEW_KEYS.has(key)) {
      notes.add(`${cardLabel}.${columnKey}.${key} has no featuremap equivalent and was dropped`)
    }
  }
  return omitUndefined({
    image: nonEmptyString(raw.image),
    checkedAt: nonEmptyString(raw.checkedAt),
    path: nonEmptyString(raw.path),
    node: nonEmptyString(raw.node),
    note: nonEmptyString(raw.note),
    text: nonEmptyString(raw.text),
  })
}

function migrateViews(
  rawCard: Raw,
  cardLabel: string,
  columnKeys: readonly string[],
  notes: ReviewNotes,
): Card['views'] {
  const views: NonNullable<Card['views']> = {}
  for (const columnKey of columnKeys) {
    if (!(columnKey in rawCard)) continue
    const value = rawCard[columnKey]
    if (value === null) views[columnKey] = null
    else if (isRecord(value)) views[columnKey] = migrateView(cardLabel, columnKey, value, notes)
  }
  return Object.keys(views).length > 0 ? views : undefined
}

function migrateCard(rawCard: Raw, flowId: string, columnKeys: readonly string[], notes: ReviewNotes): Card {
  const cardLabel = `${flowId}/${String(rawCard.id)}`
  for (const key of Object.keys(rawCard)) {
    if (MIGRATED_CARD_KEYS.has(key) || columnKeys.includes(key)) continue
    notes.add(
      key === 'same'
        ? `cards[].same (columns match flag) has no featuremap equivalent and was dropped (e.g. ${cardLabel})`
        : `${cardLabel}.${key} has no featuremap equivalent and was dropped`,
    )
  }
  return omitUndefined({
    id: String(rawCard.id ?? ''),
    code: nonEmptyString(rawCard.code),
    title: String(rawCard.title ?? ''),
    subtitle: nonEmptyString(rawCard.sub),
    note: nonEmptyString(rawCard.note),
    keywords: Array.isArray(rawCard.keywords) ? (rawCard.keywords as string[]) : undefined,
    surface: nonEmptyString(rawCard.surface),
    position: isRecord(rawCard.position) ? (rawCard.position as Card['position']) : undefined,
    conditions: accessToConditions(rawCard.access),
    views: migrateViews(rawCard, cardLabel, columnKeys, notes),
  })
}

function migrateEdges(rawEdges: unknown, cardIds: ReadonlySet<string>, flowId: string, notes: ReviewNotes): Edge[] {
  const edges: Edge[] = []
  for (const raw of asRecordList(rawEdges)) {
    const from = String(raw.from ?? '')
    const to = String(raw.to ?? '')
    if (!cardIds.has(from) || !cardIds.has(to)) {
      notes.add(`edge ${flowId}: ${from} → ${to} points at a missing card and was dropped`)
      continue
    }
    edges.push(omitUndefined({ from, to, label: nonEmptyString(raw.label), surface: nonEmptyString(raw.surface) }))
  }
  return edges
}

function uniqueCardId(cardId: string, flowId: string, taken: ReadonlySet<string>): string {
  let candidate = `${flowId}-${cardId}`
  for (let suffix = 2; taken.has(candidate); suffix += 1) candidate = `${flowId}-${cardId}-${suffix}`
  return candidate
}

function migrateFlow(rawFlow: Raw, columnKeys: readonly string[], takenCardIds: Set<string>, notes: ReviewNotes): Flow {
  const flowId = String(rawFlow.id ?? '')
  const renames = new Map<string, string>()
  const cards = asRecordList(rawFlow.cards).map((rawCard) => {
    const card = migrateCard(rawCard, flowId, columnKeys, notes)
    if (takenCardIds.has(card.id)) {
      const renamed = uniqueCardId(card.id, flowId, takenCardIds)
      notes.add(`card id "${card.id}" in flow "${flowId}" was already used by another flow; renamed to "${renamed}"`)
      renames.set(card.id, renamed)
      card.id = renamed
    }
    takenCardIds.add(card.id)
    return card
  })

  const renamedEdges = asRecordList(rawFlow.edges).map((edge) => ({
    ...edge,
    from: renames.get(String(edge.from)) ?? edge.from,
    to: renames.get(String(edge.to)) ?? edge.to,
  }))

  return omitUndefined({
    id: flowId,
    title: String(rawFlow.title ?? ''),
    subtitle: nonEmptyString(rawFlow.subtitle),
    group: nonEmptyString(rawFlow.group),
    cards,
    edges: migrateEdges(renamedEdges, new Set(cards.map((card) => card.id)), flowId, notes),
  })
}

function ensureAudiences(meta: Meta, flows: Flow[], notes: ReviewNotes): void {
  for (const flow of flows) {
    for (const card of flow.cards) {
      for (const who of card.conditions?.who ?? []) {
        if (meta.audiences[who]) continue
        meta.audiences[who] = { label: who }
        notes.add(`audience "${who}" was used by cards but missing from meta.audiences; added with label "${who}"`)
      }
    }
  }
}

export function migrateFlowDocs(raw: unknown, options: MigrationOptions = {}): MigrationResult {
  const version = options.version ?? DEFAULT_MIGRATED_VERSION
  const parsedVersion = VersionLabelSchema.safeParse(version)
  if (!parsedVersion.success) {
    throw new FeatureMapValidationError([{ path: '', message: `invalid version "${version}"` }])
  }
  if (!isRecord(raw) || !isRecord(raw.meta) || !Array.isArray(raw.flows)) {
    throw new FeatureMapValidationError([
      { path: '', message: 'not a flow-docs flows.json: expected an object with "meta" and "flows"' },
    ])
  }

  const notes = new ReviewNotes()
  const meta = migrateMeta(raw.meta, version, notes)
  const columnKeys = meta.columns.map((column) => column.key)
  const takenCardIds = new Set<string>()
  const flows = asRecordList(raw.flows).map((rawFlow) => migrateFlow(rawFlow, columnKeys, takenCardIds, notes))
  ensureAudiences(meta, flows, notes)

  const document = parseFeatureMap({ schemaVersion: SCHEMA_VERSION, meta, versions: [], flows })
  const report: MigrationReport = {
    flows: document.flows.length,
    cards: document.flows.reduce((total, flow) => total + flow.cards.length, 0),
    edges: document.flows.reduce((total, flow) => total + flow.edges.length, 0),
    reviewNotes: notes.toArray(),
  }
  return { document, report }
}
