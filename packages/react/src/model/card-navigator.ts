import type { Card, CardChange, Flow, FlowChange, Meta } from '@featuremap/schema/browser'
import type { CanvasLayout, PositionedCard } from './canvas-layout'
import { pickCover, type CoverChoice } from './cover'
import type { Rect } from './minimap'
import { isStoryFlowId } from './story-flow'
import { cardKey } from './versions'
import { VIEWER_TEXT, type ViewerText } from './viewer-text'

export type CardStatus = CardChange['type'] | 'unchanged' | 'draft' | 'deprecated'

export interface NavigatorCard {
  key: string
  node: PositionedCard
  status: CardStatus | null
}

export interface CanvasPlace {
  flowId: string
  cardKey: string | null
  reused?: { useKey: string; cardId: string }
}

function resolveCardStatus(
  card: Card,
  change: CardChange | undefined,
  isDiffEnabled: boolean,
): CardStatus | null {
  if (isDiffEnabled) return change?.type ?? 'unchanged'
  const lifecycle = card.lifecycle?.status
  return lifecycle === 'draft' || lifecycle === 'deprecated' ? lifecycle : null
}

export function listNavigatorCards(
  layout: CanvasLayout,
  cardChangesByKey: ReadonlyMap<string, CardChange>,
  isDiffEnabled: boolean,
): NavigatorCard[] {
  return layout.nodes.map((node) => {
    const key = cardKey(node.flowId, node.card.id)
    return { key, node, status: resolveCardStatus(node.card, cardChangesByKey.get(key), isDiffEnabled) }
  })
}

export function describeCard({ node, status }: NavigatorCard, text: ViewerText): string {
  const name = node.card.code ? `${node.card.code} ${node.card.title}` : node.card.title
  return status ? `${name}, ${text(status)}` : name
}

export function stepIndex(current: number, step: 1 | -1, count: number, beside = -1): number {
  if (count === 0) return -1
  if (current < 0 && beside >= 0) return beside
  if (current < 0) return step === 1 ? 0 : count - 1
  return Math.min(count - 1, Math.max(0, current + step))
}

export function tickIndexAt(offset: number, railWidth: number, count: number): number {
  if (count === 0 || railWidth <= 0) return -1
  return Math.min(count - 1, Math.max(0, Math.floor((offset / railWidth) * count)))
}

const TICK_REST = 0.4
const TICK_CURRENT = 0.86
const TICK_REACH = 16

export function tickScale(distanceFromPointer: number | null, isCurrent: boolean): number {
  const rest = isCurrent ? TICK_CURRENT : TICK_REST
  if (distanceFromPointer === null) return rest
  const closeness = Math.exp(-((distanceFromPointer / TICK_REACH) ** 2))
  return Math.max(rest, TICK_REST + (1 - TICK_REST) * closeness)
}

export function nearestCardIndex(cards: NavigatorCard[], view: Rect): number {
  const centerX = view.x + view.width / 2
  const centerY = view.y + view.height / 2
  let nearest = -1
  let shortest = Infinity
  cards.forEach(({ node }, index) => {
    const distance = Math.hypot(node.x + node.width / 2 - centerX, node.y + node.height / 2 - centerY)
    if (distance < shortest) {
      shortest = distance
      nearest = index
    }
  })
  return nearest
}

export function hasVisibleCard(layout: CanvasLayout, view: Rect): boolean {
  return [...layout.nodes, ...layout.uses].some(
    (node) =>
      node.x < view.x + view.width &&
      node.x + node.width > view.x &&
      node.y < view.y + view.height &&
      node.y + node.height > view.y,
  )
}

export interface FlowSummary {
  id: string
  title: string
  detail: string
  cover: Card | undefined
}

export function summarizeFlows(
  flows: readonly Flow[],
  flowChangesById: ReadonlyMap<string, FlowChange>,
  meta: Meta,
  text: ViewerText = VIEWER_TEXT.en,
  coverChoice: CoverChoice = {},
): FlowSummary[] {
  return flows.map((flow) => {
    const changes = flowChangesById.get(flow.id)?.cards ?? []
    const changeCounts = (['added', 'changed', 'removed'] as const).flatMap((type) => {
      const count = changes.filter((change) => change.type === type).length
      return count > 0 ? [text(`${type}Count`, { count })] : []
    })
    return {
      id: flow.id,
      title: flow.title,
      detail: [formatFlowSize(flow, text), ...changeCounts].join(' · '),
      cover: flow.cards.find((card) => pickCover(card, meta, coverChoice).status === 'image') ?? flow.cards[0],
    }
  })
}

export function formatFlowSize({ id, cards: { length: count } }: Flow, text: ViewerText): string {
  if (!isStoryFlowId(id)) return formatCardCount(count, text)
  return count === 1 ? text('oneStep') : text('stepCount', { count })
}

export function formatCardCount(count: number, text: ViewerText): string {
  return count === 1 ? text('oneCard') : text('cardCount', { count })
}
