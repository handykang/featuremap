import {
  queryFeatureMap,
  type Card,
  type CardChange,
  type FeatureMapDocument,
  type Flow,
  type FlowUse,
  type QueryMatch,
  type UseChange,
} from '@featuremap/schema/browser'
import { sourceCardId } from './story-flow'
import { cardKey, type VersionViewModel } from './versions'
import { VIEWER_TEXT, type ViewerText } from './viewer-text'

export interface FlowFilterOptions {
  selectedFlowId: string
  selectedAudience: string | null
  onlyChanged: boolean
  cardChangesByKey: ReadonlyMap<string, CardChange>
  onlyCardIds?: ReadonlySet<string> | null
  sources?: readonly Flow[]
  useChangesByKey?: ReadonlyMap<string, UseChange>
}

export interface SearchCardEntry {
  key: string
  flowId: string
  flowTitle: string
  flowGroup?: string
  cardId: string
  code?: string
  title: string
  subtitle?: string
  routes: string[]
  keywords: string[]
  who: string[]
  diffType?: CardChange['type']
  match: QueryMatch
}

export interface FlowGroupSection {
  group: string
  flows: Flow[]
}

export function groupFlows(flows: Flow[], text: ViewerText = VIEWER_TEXT.en): FlowGroupSection[] {
  const grouped = new Map<string, Flow[]>()
  for (const flow of flows) {
    const group = flow.group ?? text('generalGroup')
    const bucket = grouped.get(group) ?? []
    bucket.push(flow)
    grouped.set(group, bucket)
  }
  return [...grouped.entries()].map(([group, groupFlowsList]) => ({
    group,
    flows: groupFlowsList,
  }))
}

export function cardMatchesAudience(card: Card, audience: string | null): boolean {
  if (!audience) return true
  return (card.conditions?.who ?? []).includes(audience)
}

interface RemovedParts {
  removedCardsByFlow: ReadonlyMap<string, Card[]>
  removedUsesByFlow: ReadonlyMap<string, FlowUse[]>
}

export function withRemovedParts(flows: Flow[], { removedCardsByFlow, removedUsesByFlow }: RemovedParts): Flow[] {
  return flows.map((flow) => {
    const removedCards = removedCardsByFlow.get(flow.id)
    const removedUses = removedUsesByFlow.get(flow.id)
    return {
      ...flow,
      ...(removedCards ? { cards: [...flow.cards, ...removedCards] } : {}),
      ...(removedUses ? { uses: [...(flow.uses ?? []), ...removedUses] } : {}),
    }
  })
}

export function listUseSources({ targetFlows, baseFlows, ...removed }: RemovedParts & Pick<VersionViewModel, 'targetFlows' | 'baseFlows'>): Flow[] {
  const targetIds = new Set(targetFlows.map(({ id }) => id))
  return [...withRemovedParts(targetFlows, removed), ...baseFlows.filter(({ id }) => !targetIds.has(id))]
}

function matchesFilter(flowId: string, card: Card, { selectedAudience, onlyCardIds, onlyChanged, cardChangesByKey }: FlowFilterOptions): boolean {
  if (!cardMatchesAudience(card, selectedAudience)) return false
  if (onlyCardIds && !onlyCardIds.has(sourceCardId(card.id))) return false
  return !onlyChanged || cardChangesByKey.has(cardKey(flowId, card.id))
}

export function filterUseSources(sources: readonly Flow[], options: FlowFilterOptions): Flow[] {
  return sources.map((flow) => {
    const cardsPassing = (filter: FlowFilterOptions) => flow.cards.filter((card) => matchesFilter(flow.id, card, filter))
    const cards = [options, { ...options, onlyChanged: false }].map(cardsPassing).find(({ length }) => length > 0)
    return cards ? { ...flow, cards } : flow
  })
}

export function filterFlowsForView(flows: Flow[], options: FlowFilterOptions): Flow[] {
  const scope =
    options.selectedFlowId === 'all'
      ? flows
      : flows.filter((flow) => flow.id === options.selectedFlowId)

  const isUseVisible = (flowId: string, use: FlowUse) => {
    const source = (options.sources ?? flows).find(({ id }) => id === use.flow)
    if (!source) return false
    const isChanged = options.useChangesByKey?.has(cardKey(flowId, use.id)) ?? false
    const filter = isChanged ? { ...options, onlyChanged: false } : options
    return source.cards.length === 0 || source.cards.some((card) => matchesFilter(source.id, card, filter))
  }
  const visible = scope.map((flow) => ({
    flow,
    cards: flow.cards.filter((card) => matchesFilter(flow.id, card, options)),
    uses: (flow.uses ?? []).filter((use) => isUseVisible(flow.id, use)),
  }))
  const visibleIds = new Set(visible.flatMap(({ cards }) => cards.map((card) => card.id)))

  return visible
    .map(({ flow, cards, uses }) => {
      const useIds = new Set(uses.map(({ id }) => id))
      const isShown = (id: string) => visibleIds.has(id) || useIds.has(id)
      return {
        ...flow,
        cards,
        ...(flow.uses ? { uses } : {}),
        edges: flow.edges.filter(({ from, to }) => isShown(from) && isShown(to)),
      }
    })
    .filter((flow) => flow.cards.length > 0 || (flow.uses ?? []).length > 0 || options.selectedFlowId !== 'all')
}

export function buildSearchEntries(
  doc: FeatureMapDocument,
  viewModel: VersionViewModel,
): SearchCardEntry[] {
  const versionDoc: FeatureMapDocument = {
    ...doc,
    flows: viewModel.targetFlows,
  }
  const result = queryFeatureMap(versionDoc, {})
  const flowById = new Map(viewModel.targetFlows.map((flow) => [flow.id, flow]))

  return result.matches.map((match) => {
    const flow = flowById.get(match.flowId)
    const card = flow?.cards.find((candidate) => candidate.id === match.id)
    const routes = [
      ...(match.agent?.routes ?? []),
      ...Object.values(match.paths ?? {}),
    ]
    const uniqueRoutes = [...new Set(routes)]
    const change = viewModel.cardChangesByKey.get(cardKey(match.flowId, match.id))
    const keywords = [
      match.id,
      match.code,
      match.flowTitle,
      flow?.group,
      match.subtitle,
      match.note,
      ...(card?.keywords ?? []),
      match.conditions?.when,
      match.conditions?.where,
      match.conditions?.what,
      match.conditions?.why,
      match.conditions?.how,
      match.conditions?.ifBlocked,
      ...(match.conditions?.who ?? []),
      ...uniqueRoutes,
      ...(match.agent?.codeRefs ?? []),
      ...(match.agent?.guards ?? []),
      ...(match.agent?.testRefs ?? []),
    ].filter((value): value is string => typeof value === 'string' && value.length > 0)

    return {
      key: cardKey(match.flowId, match.id),
      flowId: match.flowId,
      flowTitle: match.flowTitle,
      ...(flow?.group !== undefined ? { flowGroup: flow.group } : {}),
      cardId: match.id,
      ...(match.code !== undefined ? { code: match.code } : {}),
      title: match.title,
      ...(match.subtitle !== undefined ? { subtitle: match.subtitle } : {}),
      routes: uniqueRoutes,
      keywords,
      who: match.conditions?.who ?? [],
      ...(change ? { diffType: change.type } : {}),
      match,
    }
  })
}
