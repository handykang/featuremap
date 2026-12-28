import path from 'node:path'
import { diffFeatureMaps, type Card, type CardChange, type Column, type Flow } from '@featuremap/schema'
import type { MapAtCommit } from './map-at-commit.js'

export type ScreenImage =
  | { kind: 'image'; sha: string; path: string }
  | { kind: 'external' }
  | { kind: 'missing' }
  | { kind: 'none' }

export interface ScreenChange {
  type: CardChange['type']
  title: string
  column: Column | undefined
  before: ScreenImage
  after: ScreenImage
}

export type TextPart = 'description' | 'conditions' | 'lifecycle' | 'views' | 'agent'

export interface TextChange {
  title: string
  parts: TextPart[]
}

export interface MapChanges {
  screens: ScreenChange[]
  texts: TextChange[]
}

const EXTERNAL_URL = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i

function imageOf(map: MapAtCommit | null, card: Card | undefined, column: string): ScreenImage {
  const reference = card?.views?.[column]?.image
  if (!map || !reference) return { kind: 'none' }
  if (EXTERNAL_URL.test(reference)) return { kind: 'external' }
  const relative = path.posix.normalize(reference.replace(/^\/+/, ''))
  if (!map.blobShaByPath.has(relative)) return { kind: 'missing' }
  return { kind: 'image', sha: map.sha, path: path.posix.join(map.folder, relative) }
}

function imageIdentity(map: MapAtCommit, reference: string): string {
  const relative = path.posix.normalize(reference.replace(/^\/+/, ''))
  return map.blobShaByPath.get(relative) ?? reference
}

function comparableCard(map: MapAtCommit, { position: _position, cover: _cover, views, ...card }: Card): Card {
  if (!views) return card
  const comparableViews = Object.entries(views).map(([column, view]) => {
    if (!view) return [column, view]
    const { checkedAt: _checkedAt, image, ...rest } = view
    return [column, image ? { ...rest, image: imageIdentity(map, image) } : rest]
  })
  return { ...card, views: Object.fromEntries(comparableViews) }
}

function comparableFlows(map: MapAtCommit | null): Flow[] {
  if (!map) return []
  return map.document.flows.map((flow) => ({ ...flow, cards: flow.cards.map((card) => comparableCard(map, card)) }))
}

function cardsByKey(map: MapAtCommit | null): Map<string, Card> {
  const entries = map?.document.flows.flatMap((flow) => flow.cards.map((card) => [`${flow.id}\0${card.id}`, card] as const))
  return new Map(entries)
}

function listColumns(base: MapAtCommit | null, head: MapAtCommit | null): Column[] {
  const byKey = new Map([base, head].flatMap((map) => map?.document.meta.columns ?? []).map((column) => [column.key, column]))
  return [...byKey.values()]
}

function changedParts(change: CardChange): TextPart[] {
  const isChanged: Record<TextPart, boolean> = {
    description: change.fields !== undefined,
    conditions: change.conditions !== undefined,
    lifecycle: change.lifecycle !== undefined,
    views: change.views !== undefined,
    agent: change.agent !== undefined,
  }
  return (Object.keys(isChanged) as TextPart[]).filter((part) => isChanged[part])
}

export function findMapChanges(base: MapAtCommit | null, head: MapAtCommit | null): MapChanges {
  const columns = listColumns(base, head)
  const beforeCards = cardsByKey(base)
  const afterCards = cardsByKey(head)
  const diff = diffFeatureMaps({ flows: comparableFlows(base) }, { flows: comparableFlows(head) })
  const screens: ScreenChange[] = []
  const texts: TextChange[] = []

  for (const change of diff.flows.flatMap(({ cards }) => cards)) {
    const key = `${change.flowId}\0${change.id}`
    const compared = columns.map((column) => ({
      column,
      before: imageOf(base, beforeCards.get(key), column.key),
      after: imageOf(head, afterCards.get(key), column.key),
    }))
    const { type, title } = change
    if (type === 'changed') {
      const changedScreens = compared.filter(({ column }) => {
        const view = change.views?.[column.key]
        return view !== undefined && view.before?.image !== view.after?.image
      })
      if (changedScreens.length === 0) texts.push({ title, parts: changedParts(change) })
      screens.push(...changedScreens.map((screen) => ({ type, title, ...screen })))
      continue
    }
    const shown = compared.filter(({ before, after }) => before.kind !== 'none' || after.kind !== 'none')
    if (shown.length === 0) screens.push({ type, title, column: undefined, before: { kind: 'none' }, after: { kind: 'none' } })
    screens.push(...shown.map((screen) => ({ type, title, ...screen })))
  }
  return { screens, texts }
}
