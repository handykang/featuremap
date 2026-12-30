import {
  AGENT_FIELDS,
  CONDITION_FIELDS,
  LIFECYCLE_FIELDS,
  USE_FIELDS,
  type Agent,
  type Card,
  type Conditions,
  type Edge,
  type FeatureMapDocument,
  type Flow,
  type FlowUse,
  type Lifecycle,
  type View,
} from './schema.js'

export interface FlowsInput {
  flows: Flow[]
}

export interface FieldChange<T = unknown> {
  before: T | undefined
  after: T | undefined
}

export type FieldChanges = Record<string, FieldChange>

export interface CardChange {
  flowId: string
  id: string
  title: string
  type: 'added' | 'removed' | 'changed'
  card?: Card
  fields?: FieldChanges
  lifecycle?: FieldChanges
  conditions?: FieldChanges
  views?: Record<string, FieldChange<View | null>>
  agent?: FieldChanges
}

export interface EdgeChange {
  from: string
  to: string
  label?: string
  type: 'added' | 'removed' | 'changed'
  before?: Edge
  after?: Edge
}

export interface UseChange {
  id: string
  flow: string
  type: 'added' | 'removed' | 'changed'
  fields?: FieldChanges
  before?: FlowUse
  after?: FlowUse
}

export interface FlowChange {
  id: string
  title: string
  type: 'added' | 'removed' | 'changed'
  fields?: FieldChanges
  cards: CardChange[]
  uses?: UseChange[]
  edges: EdgeChange[]
}

export interface DiffSummary {
  flows: { added: number; removed: number; changed: number }
  cards: { added: number; removed: number; changed: number }
  edges: { added: number; removed: number; changed: number }
  uses?: { added: number; removed: number; changed: number }
}

export interface FeatureMapDiff {
  flows: FlowChange[]
  summary: DiffSummary
}

const FLOW_FIELDS = ['title', 'subtitle', 'group', 'starts'] as const
const CARD_FIELDS = ['title', 'code', 'subtitle', 'kind', 'cover', 'note', 'keywords', 'surface', 'position'] as const

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, item]) => item !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${stableStringify(item)}`).join(',')}}`
  }
  return JSON.stringify(value) ?? 'undefined'
}

function isEqual(a: unknown, b: unknown): boolean {
  return stableStringify(a) === stableStringify(b)
}

function diffFields(
  before: object | undefined,
  after: object | undefined,
  keys: readonly string[],
): FieldChanges | undefined {
  const changes: FieldChanges = {}
  for (const key of keys) {
    const previous = (before as Record<string, unknown> | undefined)?.[key]
    const next = (after as Record<string, unknown> | undefined)?.[key]
    if (!isEqual(previous, next)) changes[key] = { before: previous, after: next }
  }
  return Object.keys(changes).length > 0 ? changes : undefined
}

function withoutShot(view: View | null | undefined): View | null | undefined {
  if (!view?.shot) return view
  const { shot: _shot, ...compared } = view
  return Object.keys(compared).length > 0 ? compared : undefined
}

function withKind(card: Card): Card {
  return { ...card, kind: card.kind ?? 'screen' }
}

function diffViews(
  before: Card['views'],
  after: Card['views'],
): Record<string, FieldChange<View | null>> | undefined {
  const keys = [...new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})])].sort()
  const changes: Record<string, FieldChange<View | null>> = {}
  for (const key of keys) {
    const previous = withoutShot(before?.[key])
    const next = withoutShot(after?.[key])
    if (!isEqual(previous, next)) changes[key] = { before: previous, after: next }
  }
  return Object.keys(changes).length > 0 ? changes : undefined
}

function diffCard(flowId: string, before: Card, after: Card): CardChange | null {
  const fields = diffFields(withKind(before), withKind(after), CARD_FIELDS)
  const lifecycle = diffFields(before.lifecycle as Lifecycle | undefined, after.lifecycle, LIFECYCLE_FIELDS)
  const conditions = diffFields(before.conditions as Conditions | undefined, after.conditions, CONDITION_FIELDS)
  const views = diffViews(before.views, after.views)
  const agent = diffFields(before.agent as Agent | undefined, after.agent, AGENT_FIELDS)

  if (!fields && !lifecycle && !conditions && !views && !agent) return null
  return {
    flowId,
    id: after.id,
    title: after.title,
    type: 'changed',
    ...(fields ? { fields } : {}),
    ...(lifecycle ? { lifecycle } : {}),
    ...(conditions ? { conditions } : {}),
    ...(views ? { views } : {}),
    ...(agent ? { agent } : {}),
  }
}

function diffCards(flowId: string, before: Card[], after: Card[]): CardChange[] {
  const beforeById = new Map(before.map((card) => [card.id, card]))
  const afterById = new Map(after.map((card) => [card.id, card]))
  const changes: CardChange[] = []

  for (const card of after) {
    const previous = beforeById.get(card.id)
    if (!previous) {
      changes.push({ flowId, id: card.id, title: card.title, type: 'added', card })
      continue
    }
    const change = diffCard(flowId, previous, card)
    if (change) changes.push(change)
  }
  for (const card of before) {
    if (!afterById.has(card.id)) {
      changes.push({ flowId, id: card.id, title: card.title, type: 'removed', card })
    }
  }
  return changes
}

function edgeKey(edge: Edge): string {
  return `${edge.from}\u0000${edge.to}\u0000${edge.label ?? ''}`
}

function edgeChange(type: EdgeChange['type'], edge: Edge, extra: Partial<EdgeChange> = {}): EdgeChange {
  return { from: edge.from, to: edge.to, ...(edge.label !== undefined ? { label: edge.label } : {}), type, ...extra }
}

function diffEdges(before: Edge[], after: Edge[]): EdgeChange[] {
  const beforeByKey = new Map(before.map((edge) => [edgeKey(edge), edge]))
  const afterByKey = new Map(after.map((edge) => [edgeKey(edge), edge]))
  const changes: EdgeChange[] = []

  for (const edge of after) {
    const previous = beforeByKey.get(edgeKey(edge))
    if (!previous) changes.push(edgeChange('added', edge, { after: edge }))
    else if (!isEqual(previous, edge)) changes.push(edgeChange('changed', edge, { before: previous, after: edge }))
  }
  for (const edge of before) {
    if (!afterByKey.has(edgeKey(edge))) changes.push(edgeChange('removed', edge, { before: edge }))
  }
  return changes
}

function diffUses(before: readonly FlowUse[] = [], after: readonly FlowUse[] = []): UseChange[] {
  const added = after.flatMap((use): UseChange[] => {
    const previous = before.find(({ id }) => id === use.id)
    if (!previous) return [{ id: use.id, flow: use.flow, type: 'added', after: use }]
    const fields = diffFields(previous, use, USE_FIELDS)
    return fields ? [{ id: use.id, flow: use.flow, type: 'changed', fields, before: previous, after: use }] : []
  })
  const removed = before
    .filter(({ id }) => !after.some((use) => use.id === id))
    .map((use): UseChange => ({ id: use.id, flow: use.flow, type: 'removed', before: use }))
  return [...added, ...removed]
}

function diffFlow(before: Flow, after: Flow): FlowChange | null {
  const fields = diffFields(before, after, FLOW_FIELDS)
  const cards = diffCards(after.id, before.cards, after.cards)
  const edges = diffEdges(before.edges, after.edges)
  const uses = diffUses(before.uses, after.uses)
  if (!fields && cards.length === 0 && uses.length === 0 && edges.length === 0) return null
  return { id: after.id, title: after.title, type: 'changed', ...(fields ? { fields } : {}), cards, ...(uses.length > 0 ? { uses } : {}), edges }
}

function wholeFlow(type: 'added' | 'removed', flow: Flow): FlowChange {
  const cards = flow.cards.map<CardChange>((card) => ({
    flowId: flow.id,
    id: card.id,
    title: card.title,
    type,
    card,
  }))
  const edges = flow.edges.map((edge) => edgeChange(type, edge, type === 'added' ? { after: edge } : { before: edge }))
  const uses = type === 'added' ? diffUses([], flow.uses) : diffUses(flow.uses, [])
  return { id: flow.id, title: flow.title, type, cards, ...(uses.length > 0 ? { uses } : {}), edges }
}

function countByType(items: Array<{ type: 'added' | 'removed' | 'changed' }>) {
  const counts = { added: 0, removed: 0, changed: 0 }
  for (const item of items) counts[item.type] += 1
  return counts
}

export function diffFeatureMaps(
  from: FlowsInput | FeatureMapDocument,
  to: FlowsInput | FeatureMapDocument,
): FeatureMapDiff {
  const fromById = new Map(from.flows.map((flow) => [flow.id, flow]))
  const toById = new Map(to.flows.map((flow) => [flow.id, flow]))
  const flows: FlowChange[] = []

  for (const flow of to.flows) {
    const previous = fromById.get(flow.id)
    if (!previous) {
      flows.push(wholeFlow('added', flow))
      continue
    }
    const change = diffFlow(previous, flow)
    if (change) flows.push(change)
  }
  for (const flow of from.flows) {
    if (!toById.has(flow.id)) flows.push(wholeFlow('removed', flow))
  }

  const uses = flows.flatMap((flow) => flow.uses ?? [])
  return {
    flows,
    summary: {
      flows: countByType(flows),
      cards: countByType(flows.flatMap((flow) => flow.cards)),
      edges: countByType(flows.flatMap((flow) => flow.edges)),
      ...(uses.length > 0 ? { uses: countByType(uses) } : {}),
    },
  }
}

export function isEmptyDiff(diff: FeatureMapDiff): boolean {
  return diff.flows.length === 0
}
