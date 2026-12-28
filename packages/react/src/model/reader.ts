import type { Card, Column, Flow, Meta } from '@featuremap/schema/browser'
import { ALL_FLOWS } from './deep-link'

const PHONE_FRAMES: ReadonlySet<Meta['frame']> = new Set(['phone', 'mobile'])

export interface ReaderPlace {
  flow: Flow
  card: Card
}

export interface ReaderImage {
  column: Column
  path: string
}

export interface ReaderNext extends ReaderPlace {
  labels: string[]
}

export function listReaderPlaces(flows: readonly Flow[]): ReaderPlace[] {
  return flows.flatMap((flow) => flow.cards.map((card) => ({ flow, card })))
}

export function openingFlowId(
  flows: readonly Flow[],
  { flowId, cardId, isReplaying }: { flowId: string; cardId: string | null; isReplaying: boolean },
): string {
  if (isReplaying) return ALL_FLOWS
  const home = flows.find(({ cards }) => cards.some(({ id }) => id === cardId))
  return home && home.id !== flowId ? ALL_FLOWS : flowId
}

function isPhoneColumn({ kind, frame }: Column, meta: Meta): boolean {
  if (frame === undefined && kind === 'app') return true
  return PHONE_FRAMES.has(frame ?? meta.frame)
}

export function listReaderImages(card: Card, meta: Meta, isPhone = false): ReaderImage[] {
  const images = meta.columns.flatMap((column) => {
    const path = card.views?.[column.key]?.image
    return path ? [{ column, path }] : []
  })
  const rank = ({ column }: ReaderImage) => (isPhone && isPhoneColumn(column, meta) ? 0 : column.kind === 'web' ? 1 : 2)
  return images.sort((a, b) => rank(a) - rank(b))
}

export function listNextPlaces(places: readonly ReaderPlace[], { flow, card }: ReaderPlace): ReaderNext[] {
  const outgoing = flow.edges.filter(({ from, to }) => from === card.id && to !== card.id)
  return places.flatMap((place) => {
    const edges = outgoing.filter(({ to }) => to === place.card.id)
    return edges.length > 0 ? [{ ...place, labels: edges.flatMap(({ label }) => label ?? []) }] : []
  })
}
