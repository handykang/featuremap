import { findUse, listCardLinks, type Card, type CardLink, type Flow } from '@featuremap/schema/browser'
import { ALL_FLOWS, type UseRef } from './deep-link'
import { findStop, storyFlowId, type StoryFlow } from './story-flow'

export interface ReaderPlace {
  flow: Flow
  card: Card
}

export interface ReaderNext extends ReaderPlace {
  labels: string[]
  usedAt: UseRef | null
}

export function listReaderPlaces(flows: readonly Flow[]): ReaderPlace[] {
  return flows.flatMap((flow) => flow.cards.map((card) => ({ flow, card })))
}

function openingFlowId(
  flows: readonly Flow[],
  { flowId, cardId, usedAt, isReplaying }: { flowId: string; cardId: string | null; usedAt: UseRef | null; isReplaying: boolean },
): string {
  if (isReplaying) return ALL_FLOWS
  if (usedAt?.flowId === flowId) return flowId
  const home = flows.find(({ cards }) => cards.some(({ id }) => id === cardId))
  return home && home.id !== flowId ? ALL_FLOWS : flowId
}

export interface ReaderOpening {
  flows: readonly Flow[]
  savedStories: readonly StoryFlow[]
  flowId: string
  cardId: string | null
  usedAt: UseRef | null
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

export function listNextPlaces(places: readonly ReaderPlace[], { flow, card }: ReaderPlace, usedAt: UseRef | null = null): ReaderNext[] {
  const flows = [...new Set(places.map((place) => place.flow))]
  const outgoing = listCardLinks(flows).filter(({ from, to, flowId, edge }) => {
    const isOwnLink = flowId === flow.id
    const leavesPlace = flowId === usedAt?.flowId && edge.from === usedAt.useId
    return from === card.id && to !== card.id && (isOwnLink || leavesPlace)
  })
  const placeAfter = ({ flowId, edge }: CardLink): UseRef | null => {
    const host = flows.find(({ id }) => id === flowId)
    if (host && findUse(host, edge.to)) return { flowId, useId: edge.to }
    return flowId === flow.id && usedAt?.flowId !== flowId ? usedAt : null
  }
  return places.flatMap((place) => {
    const links = outgoing.filter(({ to }) => to === place.card.id)
    const [link] = links
    return link ? [{ ...place, labels: links.flatMap(({ label }) => label ?? []), usedAt: placeAfter(link) }] : []
  })
}
