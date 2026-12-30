import { withoutImageRecords, withTranslations } from './locales.js'
import type { Card, Column, Conditions, FeatureMapDocument, Flow, FlowUse, Meta, Replay, Story, View } from './schema.js'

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

function isShown(column: string | undefined, columns: readonly Column[]): column is string {
  return columns.some(({ key }) => key === column)
}

function readerCard({ id, title, subtitle, cover, position, conditions, views }: Card, columns: readonly Column[]): Card & { conditions: Conditions } {
  const { what, when, where } = conditions ?? {}
  return {
    id,
    title,
    ...(subtitle !== undefined ? { subtitle } : {}),
    ...(isShown(cover, columns) ? { cover } : {}),
    ...(position !== undefined ? { position } : {}),
    conditions: {
      ...(what !== undefined ? { what } : {}),
      ...(when !== undefined ? { when } : {}),
      ...(where !== undefined ? { where } : {}),
    },
    views: readerViews(views, columns),
  }
}

const HIDDEN_VIEW_FIELDS = ['note', 'text', 'shot'] as const

function hiddenCardFields(card: Card, columns: readonly Column[]): string[] {
  const shown = readerCard(card, columns)
  const views = Object.values(card.views ?? {})
  return [
    ...Object.keys(card.conditions ?? {}).filter((field) => !(field in shown.conditions)).map((field) => `conditions.${field}`),
    ...Object.keys(card).filter((field) => !(field in shown)),
    ...HIDDEN_VIEW_FIELDS.filter((field) => views.some((view) => view?.[field])).map((field) => `views.${field}`),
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

function readerUse({ id, flow, subtitle, enter, exit, position }: FlowUse): FlowUse {
  return {
    id,
    flow,
    ...(subtitle !== undefined ? { subtitle } : {}),
    ...(enter !== undefined ? { enter } : {}),
    ...(exit !== undefined ? { exit } : {}),
    ...(position !== undefined ? { position } : {}),
  }
}

function readerFlow({ id, title, subtitle, group, starts, cards, uses, edges }: Flow, columns: readonly Column[]): Flow {
  return {
    id,
    title,
    ...(subtitle !== undefined ? { subtitle } : {}),
    ...(group !== undefined ? { group } : {}),
    ...(starts !== undefined ? { starts } : {}),
    cards: cards.map((card) => readerCard(card, columns)),
    ...(uses ? { uses: uses.map(readerUse) } : {}),
    edges: edges.map(({ from, to, label }) => ({ from, to, ...(label !== undefined ? { label } : {}) })),
  }
}

function readerReplay({ id, title, video, size, steps }: Replay): Replay {
  return { id, title, video, size, steps }
}

function readerStory({ id, title, subtitle, steps }: Story, columns: readonly Column[]): Story {
  return {
    id,
    title,
    ...(subtitle !== undefined ? { subtitle } : {}),
    steps: steps.map(({ card, column }) => ({ card, ...(isShown(column, columns) ? { column } : {}) })),
  }
}

export function toReaderDocument({ schemaVersion, meta, flows, replays, stories, locales }: FeatureMapDocument): FeatureMapDocument {
  const shownMeta = readerMeta(meta)
  const document: FeatureMapDocument = {
    schemaVersion,
    meta: shownMeta,
    versions: [],
    flows: flows.map((flow) => readerFlow(flow, shownMeta.columns)),
    ...(replays ? { replays: replays.map(readerReplay) } : {}),
    ...(stories ? { stories: stories.map((story) => readerStory(story, shownMeta.columns)) } : {}),
  }
  return withTranslations(document, withoutImageRecords(locales))
}
