import type { Agent, Card, Conditions, Edge, FeatureMapDocument, Flow, Lifecycle, Story } from './schema.js'
import { findUse, listEntryCards, listExitCards, listUsePlaces } from './uses.js'

export interface QueryFilters {
  who?: string
  route?: string
  flow?: string
  card?: string
  story?: string
  keyword?: string
}

export interface QueryLink {
  card?: string
  flow?: string
  use?: string
  label?: string
}

export interface QueryUse {
  flowId: string
  id: string
  flow: string
  flowTitle: string
  subtitle?: string
  enter?: string[]
  exit?: string[]
}

export interface QueryMatch {
  flowId: string
  flowTitle: string
  id: string
  code?: string
  title: string
  subtitle?: string
  note?: string
  surface?: string
  lifecycle?: Lifecycle
  conditions?: Conditions
  agent?: Agent
  paths?: Record<string, string>
  from?: QueryLink[]
  to?: QueryLink[]
  usedIn?: Array<{ flow: string; use: string }>
  step?: number
  column?: string
}

export interface QueryResult {
  filters: QueryFilters
  total: number
  matches: QueryMatch[]
  uses?: QueryUse[]
}

function normalizeRoute(route: string): string[] {
  const withoutQuery = route.split(/[?#]/)[0] ?? ''
  return withoutQuery.split('/').filter((segment) => segment !== '')
}

function isParamSegment(segment: string): boolean {
  return segment === '*' || segment.startsWith(':') || (segment.startsWith('[') && segment.endsWith(']'))
}

export function routesMatch(a: string, b: string): boolean {
  const left = normalizeRoute(a)
  const right = normalizeRoute(b)
  if (left.length !== right.length) return false
  return left.every((segment, index) => {
    const other = right[index] as string
    return segment === other || isParamSegment(segment) || isParamSegment(other)
  })
}

function cardRoutes(card: Card): string[] {
  const viewPaths = Object.values(card.views ?? {}).flatMap((view) => (view?.path ? [view.path] : []))
  return [...(card.agent?.routes ?? []), ...viewPaths]
}

function searchableText(flow: Flow, card: Card): string {
  const conditions = card.conditions
  return [
    flow.id,
    flow.title,
    card.id,
    card.code,
    card.title,
    card.subtitle,
    card.note,
    ...(card.keywords ?? []),
    conditions?.when,
    conditions?.where,
    conditions?.what,
    conditions?.why,
    conditions?.how,
    conditions?.ifBlocked,
    ...(card.agent?.routes ?? []),
    ...(card.agent?.codeRefs ?? []),
  ]
    .filter((part): part is string => typeof part === 'string')
    .join('\n')
    .toLowerCase()
}

function matchesFilters(flow: Flow, card: Card, filters: QueryFilters): boolean {
  if (filters.flow !== undefined && flow.id !== filters.flow) return false
  if (filters.card !== undefined && card.id !== filters.card && card.code !== filters.card) return false
  if (filters.who !== undefined && !(card.conditions?.who ?? []).includes(filters.who)) return false
  if (filters.route !== undefined) {
    const route = filters.route
    if (!cardRoutes(card).some((candidate) => routesMatch(candidate, route))) return false
  }
  if (filters.keyword !== undefined && !searchableText(flow, card).includes(filters.keyword.toLowerCase())) {
    return false
  }
  return true
}

function describeEnd(flow: Flow, edge: Edge, end: 'from' | 'to', flows: readonly Flow[]): QueryLink[] {
  const label = edge.label ? { label: edge.label } : {}
  const use = findUse(flow, edge[end])
  if (!use) return [{ card: edge[end], ...label }]
  const place = { flow: use.flow, use: use.id, ...label }
  const source = flows.find(({ id }) => id === use.flow)
  const cards = source ? (end === 'to' ? listEntryCards(use, source) : listExitCards(use, source)) : []
  return cards.length > 0 ? cards.map((card) => ({ card, ...place })) : [place]
}

function listUses(flows: readonly Flow[], filters: QueryFilters, matches: readonly QueryMatch[]): QueryUse[] {
  const shownFlows = new Set([...matches.map(({ flowId }) => flowId), ...(filters.flow !== undefined ? [filters.flow] : [])])
  return flows
    .filter(({ id }) => shownFlows.has(id))
    .flatMap(({ id: flowId, uses = [] }) =>
      uses.flatMap((use) => {
        const source = flows.find(({ id }) => id === use.flow)
        if (!source) return []
        const [enter, exit] = [listEntryCards(use, source), listExitCards(use, source)]
        return [
          {
            flowId,
            id: use.id,
            flow: use.flow,
            flowTitle: source.title,
            ...(use.subtitle !== undefined ? { subtitle: use.subtitle } : {}),
            ...(enter.length > 0 ? { enter } : {}),
            ...(exit.length > 0 ? { exit } : {}),
          },
        ]
      }),
    )
}

function toMatch(flow: Flow, card: Card, flows: readonly Flow[]): QueryMatch {
  const paths = Object.fromEntries(
    Object.entries(card.views ?? {}).flatMap(([key, view]) => (view?.path ? [[key, view.path]] : [])),
  )
  const incoming = flow.edges.filter((edge) => edge.to === card.id)
  const outgoing = flow.edges.filter((edge) => edge.from === card.id)
  const usedIn = listUsePlaces(flows, flow.id).map((place) => ({ flow: place.flow.id, use: place.use.id }))

  return {
    flowId: flow.id,
    flowTitle: flow.title,
    id: card.id,
    ...(card.code !== undefined ? { code: card.code } : {}),
    title: card.title,
    ...(card.subtitle !== undefined ? { subtitle: card.subtitle } : {}),
    ...(card.note !== undefined ? { note: card.note } : {}),
    ...(card.surface !== undefined ? { surface: card.surface } : {}),
    ...(card.lifecycle ? { lifecycle: card.lifecycle } : {}),
    ...(card.conditions ? { conditions: card.conditions } : {}),
    ...(card.agent ? { agent: card.agent } : {}),
    ...(Object.keys(paths).length > 0 ? { paths } : {}),
    ...(incoming.length > 0
      ? { from: incoming.flatMap((edge) => describeEnd(flow, edge, 'from', flows)) }
      : {}),
    ...(outgoing.length > 0
      ? { to: outgoing.flatMap((edge) => describeEnd(flow, edge, 'to', flows)) }
      : {}),
    ...(usedIn.length > 0 ? { usedIn } : {}),
  }
}

function inStoryOrder(matches: QueryMatch[], stories: Story[] = [], storyId: string): QueryMatch[] {
  const matchById = new Map(matches.map((match) => [match.id, match]))
  const steps = stories.find(({ id }) => id === storyId)?.steps ?? []
  return steps.flatMap(({ card, column }, index) => {
    const match = matchById.get(card)
    return match ? [{ ...match, step: index + 1, ...(column !== undefined ? { column } : {}) }] : []
  })
}

export function queryFeatureMap(doc: FeatureMapDocument, filters: QueryFilters = {}): QueryResult {
  const found = doc.flows.flatMap((flow) =>
    flow.cards.filter((card) => matchesFilters(flow, card, filters)).map((card) => toMatch(flow, card, doc.flows)),
  )
  const matches = filters.story === undefined ? found : inStoryOrder(found, doc.stories, filters.story)
  const uses = listUses(doc.flows, filters, matches)
  return { filters, total: matches.length, matches, ...(uses.length > 0 ? { uses } : {}) }
}
