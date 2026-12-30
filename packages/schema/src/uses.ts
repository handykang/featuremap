import type { Card, Edge, Flow, FlowUse } from './schema.js'

export interface CardLink extends Edge {
  flowId: string
  edge: Edge
}

export interface UsePlace {
  flow: Flow
  use: FlowUse
}

export function findUse({ uses = [] }: Pick<Flow, 'uses'>, id: string): FlowUse | undefined {
  return uses.find((use) => use.id === id)
}

export function listUsePlaces(flows: readonly Flow[], sourceFlowId: string): UsePlace[] {
  return flows.flatMap((flow) => (flow.uses ?? []).filter((use) => use.flow === sourceFlowId).map((use) => ({ flow, use })))
}

function findFirstCard({ cards, edges, uses = [] }: Flow): Card | undefined {
  const leaving = cards.filter(({ id }) => edges.some(({ from }) => from === id))
  const isEnteredFrom = (id: string, isCounted: (from: string) => boolean) => edges.some(({ from, to }) => to === id && from !== id && isCounted(from))
  return (
    leaving.find(({ id }) => !isEnteredFrom(id, () => true)) ??
    leaving.find(({ id }) => !isEnteredFrom(id, (from) => !findUse({ uses }, from))) ??
    cards[0]
  )
}

export function listEntryCards({ enter }: Pick<FlowUse, 'enter'>, source: Flow): string[] {
  if (enter !== undefined) return [enter]
  if (source.starts) return source.starts
  const first = findFirstCard(source)
  return first ? [first.id] : []
}

export function listExitCards({ exit }: Pick<FlowUse, 'exit'>, { cards, edges }: Flow): string[] {
  if (exit !== undefined) return [exit]
  const last = cards.filter(({ id }) => !edges.some(({ from, to }) => from === id && to !== id)).map(({ id }) => id)
  return last.length === 1 ? last : []
}

export function listCardLinks(flows: readonly Flow[]): CardLink[] {
  const flowById = new Map(flows.map((flow) => [flow.id, flow]))
  return flows.flatMap((flow) => {
    const cardsAt = (id: string, listCards: typeof listEntryCards | typeof listExitCards): string[] => {
      const use = findUse(flow, id)
      const source = use && flowById.get(use.flow)
      if (use) return source ? listCards(use, source) : []
      return [id]
    }
    return flow.edges.flatMap((edge) =>
      cardsAt(edge.from, listExitCards).flatMap((from) => cardsAt(edge.to, listEntryCards).map((to) => ({ ...edge, from, to, flowId: flow.id, edge }))),
    )
  })
}
