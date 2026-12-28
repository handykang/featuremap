import type { Card, Column, Conditions, FeatureMapDocument, Flow, Meta, Replay, View } from './schema.js'

const FIELDS_NOT_SHOWN = { audiences: {}, staleAfterDays: 30 }

function readerColumns(columns: readonly Column[]): Column[] {
  const screens = columns.filter(({ kind }) => kind !== 'figma')
  return (screens.length > 0 ? screens : columns).map(({ key, label, kind, frame }) => ({
    key,
    label,
    kind,
    ...(frame !== undefined ? { frame } : {}),
  }))
}

function readerMeta({ name, lang, frame, currentVersion, columns }: Meta): Meta {
  return { name, lang, frame, currentVersion, columns: readerColumns(columns), ...FIELDS_NOT_SHOWN }
}

function readerViews(views: Card['views'], columns: readonly Column[]): Record<string, View> {
  return Object.fromEntries(
    columns.flatMap(({ key }) => {
      const image = views?.[key]?.image
      return image ? [[key, { image }]] : []
    }),
  )
}

function readerCard({ id, title, subtitle, position, conditions, views }: Card, columns: readonly Column[]): Card & { conditions: Conditions } {
  const { what, when, where } = conditions ?? {}
  return {
    id,
    title,
    ...(subtitle !== undefined ? { subtitle } : {}),
    ...(position !== undefined ? { position } : {}),
    conditions: {
      ...(what !== undefined ? { what } : {}),
      ...(when !== undefined ? { when } : {}),
      ...(where !== undefined ? { where } : {}),
    },
    views: readerViews(views, columns),
  }
}

const VIEW_TEXT_FIELDS = ['note', 'text'] as const

function hiddenCardFields(card: Card, columns: readonly Column[]): string[] {
  const shown = readerCard(card, columns)
  const views = Object.values(card.views ?? {})
  return [
    ...Object.keys(card.conditions ?? {}).filter((field) => !(field in shown.conditions)).map((field) => `conditions.${field}`),
    ...Object.keys(card).filter((field) => !(field in shown)),
    ...VIEW_TEXT_FIELDS.filter((field) => views.some((view) => view?.[field])).map((field) => `views.${field}`),
  ]
}

export interface HiddenField {
  field: string
  cards: number
}

export function listFieldsHiddenFromReaders({ meta, flows }: FeatureMapDocument): HiddenField[] {
  const columns = readerColumns(meta.columns)
  const cardsByField = new Map<string, number>()
  for (const card of flows.flatMap(({ cards }) => cards)) {
    for (const field of hiddenCardFields(card, columns)) cardsByField.set(field, (cardsByField.get(field) ?? 0) + 1)
  }
  return [...cardsByField].map(([field, cards]) => ({ field, cards }))
}

function readerFlow({ id, title, subtitle, group, cards, edges }: Flow, columns: readonly Column[]): Flow {
  return {
    id,
    title,
    ...(subtitle !== undefined ? { subtitle } : {}),
    ...(group !== undefined ? { group } : {}),
    cards: cards.map((card) => readerCard(card, columns)),
    edges: edges.map(({ from, to, label }) => ({ from, to, ...(label !== undefined ? { label } : {}) })),
  }
}

function readerReplay({ id, title, video, size, steps }: Replay): Replay {
  return { id, title, video, size, steps }
}

export function toReaderDocument({ schemaVersion, meta, flows, replays }: FeatureMapDocument): FeatureMapDocument {
  const shownMeta = readerMeta(meta)
  return {
    schemaVersion,
    meta: shownMeta,
    versions: [],
    flows: flows.map((flow) => readerFlow(flow, shownMeta.columns)),
    ...(replays ? { replays: replays.map(readerReplay) } : {}),
  }
}
