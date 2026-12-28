import type { Card, Flow } from '@featuremap/schema/browser'
import { ALL_FLOWS } from './deep-link'
import { findStop, storyFlowId, type StoryFlow } from './story-flow'

export interface ReaderPlace {
  flow: Flow
  card: Card
}

export interface ReaderNext extends ReaderPlace {
  labels: string[]
}

export function listReaderPlaces(flows: readonly Flow[]): ReaderPlace[] {
  return flows.flatMap((flow) => flow.cards.map((card) => ({ flow, card })))
}

function openingFlowId(
  flows: readonly Flow[],
  { flowId, cardId, isReplaying }: { flowId: string; cardId: string | null; isReplaying: boolean },
): string {
  if (isReplaying) return ALL_FLOWS
  const home = flows.find(({ cards }) => cards.some(({ id }) => id === cardId))
  return home && home.id !== flowId ? ALL_FLOWS : flowId
}

export interface ReaderOpening {
  flows: readonly Flow[]
  savedStories: readonly StoryFlow[]
  flowId: string
  cardId: string | null
  storylineId: string | undefined
  storylineStep: number | undefined
  isReplaying: boolean
}

export function openReader({ flows, savedStories, storylineId, storylineStep, ...link }: ReaderOpening): {
  flowId: string
  cardId: string | null
} {
  const saved = savedStories.find(({ story }) => story.id === storylineId)
  const stop = saved && link.cardId !== null ? findStop(saved, link.cardId, storylineStep) : undefined
  const isCardOutside = link.cardId !== null && stop === undefined
  if (saved && !isCardOutside && !link.isReplaying) return { flowId: storyFlowId(saved.story.id), cardId: stop?.id ?? null }
  return { flowId: openingFlowId(flows, link), cardId: link.cardId }
}

export function listNextPlaces(places: readonly ReaderPlace[], { flow, card }: ReaderPlace): ReaderNext[] {
  const outgoing = flow.edges.filter(({ from, to }) => from === card.id && to !== card.id)
  return places.flatMap((place) => {
    const edges = outgoing.filter(({ to }) => to === place.card.id)
    return edges.length > 0 ? [{ ...place, labels: edges.flatMap(({ label }) => label ?? []) }] : []
  })
}
