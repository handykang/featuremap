import type { CanvasLayout, PositionedCard, PositionedEdge } from './canvas-layout'
import { cardKey } from './versions'

export interface LinkedPath {
  cards: ReadonlySet<string>
  edges: ReadonlySet<PositionedEdge>
}

interface Link {
  edge: PositionedEdge
  from: string
  to: string
  start: PositionedCard
  end: PositionedCard
}

type Reach = (key: string) => ReadonlySet<string>

function listLinks({ nodes, edges }: CanvasLayout): Link[] {
  const nodeByKey = new Map(nodes.map((node) => [cardKey(node.flowId, node.card.id), node]))
  const keyById = new Map(nodes.map((node) => [node.card.id, cardKey(node.flowId, node.card.id)]))
  return edges.flatMap((edge) => {
    const find = (id: string) => (nodeByKey.has(cardKey(edge.flowId, id)) ? cardKey(edge.flowId, id) : keyById.get(id))
    const [from, to] = [find(edge.from), find(edge.to)]
    if (from === undefined || to === undefined) return []
    const [start, end] = [nodeByKey.get(from), nodeByKey.get(to)]
    return start && end ? [{ edge, from, to, start, end }] : []
  })
}

function createReach(links: readonly Link[]): Reach {
  const nextByKey = new Map<string, string[]>()
  for (const { from, to } of links) nextByKey.set(from, [...(nextByKey.get(from) ?? []), to])
  const known = new Map<string, ReadonlySet<string>>()
  return (key) => {
    const cached = known.get(key)
    if (cached) return cached
    const reached = new Set<string>()
    const queue = [key]
    for (let at = queue.pop(); at !== undefined; at = queue.pop()) {
      for (const next of nextByKey.get(at) ?? []) {
        if (reached.has(next)) continue
        reached.add(next)
        queue.push(next)
      }
    }
    known.set(key, reached)
    return reached
  }
}

function isReturning({ from, to, start, end }: Link, reach: Reach): boolean {
  if (from === to) return true
  return end.x <= start.x && end.y <= start.y && reach(to).has(from)
}

export function findLinkedPath(layout: CanvasLayout, key: string): LinkedPath {
  const links = listLinks(layout)
  const reach = createReach(links)
  const returning = new Set(links.filter((link) => isReturning(link, reach)))
  const cards = new Set([key])
  const edges = new Set<PositionedEdge>()
  const walk = (near: 'from' | 'to', far: 'from' | 'to') => {
    const seen = new Set([key])
    const queue = [key]
    for (let at = queue.shift(); at !== undefined; at = queue.shift()) {
      for (const link of links) {
        if (link[near] !== at || (returning.has(link) && at !== key)) continue
        edges.add(link.edge)
        cards.add(link[far])
        if (seen.has(link[far]) || returning.has(link)) continue
        seen.add(link[far])
        queue.push(link[far])
      }
    }
  }
  walk('from', 'to')
  walk('to', 'from')
  return { cards, edges }
}

function findFlowStarts(nodes: readonly PositionedCard[], links: readonly Link[]): string[] {
  const reach = createReach(links)
  const colByKey = new Map(nodes.map((node) => [cardKey(node.flowId, node.card.id), node.col]))
  const colOf = (key: string) => colByKey.get(key) ?? 0
  const keys = [...colByKey.keys()]
  const leadingTo = (key: string) => keys.filter((other) => other !== key && reach(other).has(key))
  const leaving = keys.filter((key) => links.some(({ from }) => from === key))
  const starts = leaving.filter((key) => {
    const arriving = links.filter(({ from, to }) => to === key && from !== key)
    return (
      arriving.every((link) => isReturning(link, reach) && colOf(link.from) > colOf(key)) &&
      leadingTo(key).every((other) => colOf(other) >= colOf(key))
    )
  })
  for (const key of leaving) {
    const isCovered = starts.some((start) => start === key || reach(start).has(key))
    const isEnteredFromOutside = leadingTo(key).some((other) => !reach(key).has(other))
    if (!isCovered && !isEnteredFromOutside) starts.push(key)
  }
  return starts
}

export function findStartCards(layout: CanvasLayout): ReadonlySet<string> {
  const links = listLinks(layout)
  return new Set(
    layout.lanes.flatMap(({ flowId, starts }) => {
      const nodes = layout.nodes.filter((node) => node.flowId === flowId)
      if (starts) return nodes.filter(({ card }) => starts.includes(card.id)).map(({ card }) => cardKey(flowId, card.id))
      return findFlowStarts(nodes, links.filter(({ start, end }) => start.flowId === flowId && end.flowId === flowId))
    }),
  )
}
