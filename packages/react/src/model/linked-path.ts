import type { CanvasLayout, PositionedEdge } from './canvas-layout'
import { cardKey } from './versions'

export interface LinkedPath {
  cards: ReadonlySet<string>
  edges: ReadonlySet<PositionedEdge>
}

interface Link {
  edge: PositionedEdge
  from: string
  to: string
  isBackward: boolean
}

function listLinks({ nodes, edges }: CanvasLayout): Link[] {
  const nodeByKey = new Map(nodes.map((node) => [cardKey(node.flowId, node.card.id), node]))
  const keyById = new Map(nodes.map((node) => [node.card.id, cardKey(node.flowId, node.card.id)]))
  return edges.flatMap((edge) => {
    const find = (id: string) => (nodeByKey.has(cardKey(edge.flowId, id)) ? cardKey(edge.flowId, id) : keyById.get(id))
    const [from, to] = [find(edge.from), find(edge.to)]
    if (from === undefined || to === undefined) return []
    const [start, end] = [nodeByKey.get(from), nodeByKey.get(to)]
    const isBackward = !!start && !!end && end.x <= start.x && end.y <= start.y
    return [{ edge, from, to, isBackward }]
  })
}

export function findLinkedPath(layout: CanvasLayout, key: string): LinkedPath {
  const links = listLinks(layout)
  const cards = new Set([key])
  const edges = new Set<PositionedEdge>()
  const walk = (near: 'from' | 'to', far: 'from' | 'to') => {
    const seen = new Set([key])
    const queue = [key]
    for (let at = queue.shift(); at !== undefined; at = queue.shift()) {
      for (const link of links) {
        if (link[near] !== at || (link.isBackward && at !== key)) continue
        edges.add(link.edge)
        cards.add(link[far])
        if (seen.has(link[far]) || link.isBackward) continue
        seen.add(link[far])
        queue.push(link[far])
      }
    }
  }
  walk('from', 'to')
  walk('to', 'from')
  return { cards, edges }
}

export function findStartCards(layout: CanvasLayout): ReadonlySet<string> {
  const links = listLinks(layout)
  const starts = new Set<string>()
  for (const { flowId } of layout.lanes) {
    const own = layout.nodes.filter((node) => node.flowId === flowId).map((node) => cardKey(flowId, node.card.id))
    const leaving = own.filter((key) => links.some(({ from }) => from === key))
    const roots = leaving.filter((key) => !links.some(({ from, to, isBackward }) => to === key && from !== key && !isBackward))
    for (const key of roots.length > 0 ? roots : leaving.slice(0, 1)) starts.add(key)
  }
  return starts
}
