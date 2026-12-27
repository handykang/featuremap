import type { Card, Column, FeatureMapDocument, Flow, Meta, Replay, View } from './schema.js'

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

function readerCard({ id, title, subtitle, position, conditions, views }: Card, columns: readonly Column[]): Card {
  const { what, when } = conditions ?? {}
  return {
    id,
    title,
    ...(subtitle !== undefined ? { subtitle } : {}),
    ...(position !== undefined ? { position } : {}),
    conditions: { ...(what !== undefined ? { what } : {}), ...(when !== undefined ? { when } : {}) },
    views: readerViews(views, columns),
  }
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
