import type { Card, Column, Flow, Meta } from '@featuremap/schema/browser'
import { ALL_FLOWS } from './deep-link'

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

export function listReaderImages(card: Card, meta: Meta): ReaderImage[] {
  const images = meta.columns.flatMap((column) => {
    const path = card.views?.[column.key]?.image
    return path ? [{ column, path }] : []
  })
  const isWeb = ({ column }: ReaderImage) => column.kind === 'web'
  return [...images.filter(isWeb), ...images.filter((image) => !isWeb(image))]
}

export function listNextPlaces(places: readonly ReaderPlace[], { flow, card }: ReaderPlace): ReaderNext[] {
  const outgoing = flow.edges.filter(({ from, to }) => from === card.id && to !== card.id)
  return places.flatMap((place) => {
    const edges = outgoing.filter(({ to }) => to === place.card.id)
    return edges.length > 0 ? [{ ...place, labels: edges.flatMap(({ label }) => label ?? []) }] : []
  })
}
