import type { ZodType } from 'zod'
import { FeatureMapValidationError, formatPath, type ValidationIssue } from './errors.js'
import { validateLocales } from './locales.js'
import {
  FeatureMapDocumentSchema,
  type Edge,
  type FeatureMapDocument,
  type Flow,
  type Meta,
  type Replay,
  type Story,
} from './schema.js'

export type ParseResult<T> = { ok: true; value: T } | { ok: false; issues: ValidationIssue[] }

export function parseWith<T>(schema: ZodType<T>, raw: unknown, file?: string): ParseResult<T> {
  const result = schema.safeParse(raw)
  if (result.success) return { ok: true, value: result.data }
  return {
    ok: false,
    issues: result.error.issues.map((issue) => ({
      path: formatPath(issue.path),
      message: issue.message,
      ...(file ? { file } : {}),
    })),
  }
}

function duplicates(values: string[]): string[] {
  const seen = new Set<string>()
  const repeated = new Set<string>()
  for (const value of values) {
    if (seen.has(value)) repeated.add(value)
    seen.add(value)
  }
  return [...repeated]
}

export function validateMeta(meta: Meta): ValidationIssue[] {
  const issues: ValidationIssue[] = []
  const columnKeys = meta.columns.map((column) => column.key)
  for (const key of duplicates(columnKeys)) {
    issues.push({ path: 'meta.columns', message: `duplicate column key "${key}"` })
  }
  for (const [index, surface] of (meta.surfaces ?? []).entries()) {
    if (!columnKeys.includes(surface)) {
      issues.push({
        path: `meta.surfaces[${index}]`,
        message: `surface "${surface}" is not a key of meta.columns`,
      })
    }
  }
  return issues
}

function validateEdges(
  edges: Edge[],
  endIds: ReadonlySet<string>,
  surfaces: string[],
  flowPath: string,
): ValidationIssue[] {
  const issues: ValidationIssue[] = []
  for (const [index, edge] of edges.entries()) {
    const edgePath = `${flowPath}.edges[${index}]`
    if (!endIds.has(edge.from)) {
      issues.push({ path: `${edgePath}.from`, message: `card "${edge.from}" does not exist in this flow` })
    }
    if (!endIds.has(edge.to)) {
      issues.push({ path: `${edgePath}.to`, message: `card "${edge.to}" does not exist in this flow` })
    }
    if (edge.surface && edge.surface !== 'both' && !surfaces.includes(edge.surface)) {
      issues.push({
        path: `${edgePath}.surface`,
        message: `surface "${edge.surface}" is not "both" or one of meta.surfaces`,
      })
    }
  }
  return issues
}

function validateUses(flow: Flow, flows: readonly Flow[], flowPath: string): ValidationIssue[] {
  const uses = flow.uses ?? []
  const cardIds = new Set(flow.cards.map(({ id }) => id))
  const repeated = duplicates(uses.map(({ id }) => id)).map((id) => ({ path: `${flowPath}.uses`, message: `duplicate id "${id}" in uses` }))
  const issues = uses.flatMap((use, index): ValidationIssue[] => {
    const usePath = `${flowPath}.uses[${index}]`
    const shadowed = cardIds.has(use.id) ? [{ path: `${usePath}.id`, message: `"${use.id}" is already the id of a card in this flow` }] : []
    if (use.flow === flow.id) return [...shadowed, { path: `${usePath}.flow`, message: `flow "${flow.id}" cannot use itself` }]
    const source = flows.find(({ id }) => id === use.flow)
    if (!source) return [...shadowed, { path: `${usePath}.flow`, message: `flow "${use.flow}" does not exist` }]
    const unknownCards = (['enter', 'exit'] as const).flatMap((end) => {
      const cardId = use[end]
      const isKnown = cardId === undefined || source.cards.some(({ id }) => id === cardId)
      return isKnown ? [] : [{ path: `${usePath}.${end}`, message: `card "${cardId}" does not exist in flow "${use.flow}"` }]
    })
    return [...shadowed, ...unknownCards]
  })
  return [...repeated, ...issues]
}

export function validateFlows(flows: Flow[], meta: Meta | null): ValidationIssue[] {
  const issues: ValidationIssue[] = []
  const columnKeys = meta ? new Set(meta.columns.map((column) => column.key)) : null
  const audienceKeys = meta ? new Set(Object.keys(meta.audiences)) : null
  const surfaces = meta?.surfaces ?? []

  for (const id of duplicates(flows.map((flow) => flow.id))) {
    issues.push({ path: 'flows', message: `duplicate flow id "${id}"` })
  }

  const allCardIds = flows.flatMap((flow) => flow.cards.map((card) => card.id))
  for (const id of duplicates(allCardIds)) {
    issues.push({ path: 'flows', message: `duplicate card id "${id}"` })
  }

  for (const [flowIndex, flow] of flows.entries()) {
    const flowPath = `flows[${flowIndex}]`
    const cardIds = new Set(flow.cards.map((card) => card.id))
    const endIds = new Set([...cardIds, ...(flow.uses ?? []).map(({ id }) => id)])
    issues.push(...validateUses(flow, flows, flowPath))
    issues.push(...validateEdges(flow.edges, endIds, surfaces, flowPath))
    for (const [index, start] of (flow.starts ?? []).entries()) {
      if (!cardIds.has(start)) {
        issues.push({ path: `${flowPath}.starts[${index}]`, message: `card "${start}" does not exist in this flow` })
      }
    }

    for (const [cardIndex, card] of flow.cards.entries()) {
      const cardPath = `${flowPath}.cards[${cardIndex}]`

      if (meta && card.surface && !surfaces.includes(card.surface)) {
        issues.push({
          path: `${cardPath}.surface`,
          message: `surface "${card.surface}" is not one of meta.surfaces`,
        })
      }

      if (audienceKeys) {
        for (const [whoIndex, who] of (card.conditions?.who ?? []).entries()) {
          if (!audienceKeys.has(who)) {
            issues.push({
              path: `${cardPath}.conditions.who[${whoIndex}]`,
              message: `audience "${who}" is not a key of meta.audiences`,
            })
          }
        }
      }

      if (columnKeys) {
        if (card.cover !== undefined && !columnKeys.has(card.cover)) {
          issues.push({ path: `${cardPath}.cover`, message: `column "${card.cover}" is not a key of meta.columns` })
        }
        for (const key of Object.keys(card.views ?? {})) {
          if (!columnKeys.has(key)) {
            issues.push({
              path: `${cardPath}.views.${key}`,
              message: `column "${key}" is not a key of meta.columns`,
            })
          }
        }
      }
    }
  }
  return issues
}

function timesInOrder({ steps }: Replay): number[] {
  return steps.flatMap(({ startsAt, action, endsAt }) => [
    startsAt,
    action.at,
    ...(action.type === 'type' ? [action.until] : []),
    endsAt,
  ])
}

export function validateReplays(replays: Replay[], flows: Flow[]): ValidationIssue[] {
  const cardIds = new Set(flows.flatMap((flow) => flow.cards.map((card) => card.id)))
  const repeated = duplicates(replays.map(({ id }) => id)).map((id) => ({
    path: 'replays',
    message: `duplicate replay id "${id}"`,
  }))
  return replays.reduce<ValidationIssue[]>((issues, replay, index) => {
    const unknown = replay.steps.flatMap(({ card }, step) =>
      cardIds.has(card)
        ? []
        : [{ path: `replays[${index}].steps[${step}].card`, message: `card "${card}" does not exist in any flow` }],
    )
    const times = timesInOrder(replay)
    const isInOrder = times.every((time, position) => position === 0 || time >= times[position - 1]!)
    const disorder = { path: `replays[${index}].steps`, message: 'step times must not go backwards' }
    return [...issues, ...unknown, ...(isInOrder ? [] : [disorder])]
  }, repeated)
}

export function validateStories(stories: Story[], flows: Flow[], meta: Meta): ValidationIssue[] {
  const cardIds = new Set(flows.flatMap((flow) => flow.cards.map((card) => card.id)))
  const columnKeys = new Set(meta.columns.map(({ key }) => key))
  const repeated = duplicates(stories.map(({ id }) => id)).map((id) => ({
    path: 'stories',
    message: `duplicate story id "${id}"`,
  }))
  const unknown = stories.flatMap(({ steps }, index) =>
    steps.flatMap(({ card, column }, step) => {
      const stepPath = `stories[${index}].steps[${step}]`
      return [
        ...(cardIds.has(card) ? [] : [{ path: `${stepPath}.card`, message: `card "${card}" does not exist in any flow` }]),
        ...(column === undefined || columnKeys.has(column)
          ? []
          : [{ path: `${stepPath}.column`, message: `column "${column}" is not a key of meta.columns` }]),
      ]
    }),
  )
  return [...repeated, ...unknown]
}

export function validateDocument(doc: FeatureMapDocument): ValidationIssue[] {
  const issues = [
    ...validateMeta(doc.meta),
    ...validateFlows(doc.flows, doc.meta),
    ...validateReplays(doc.replays ?? [], doc.flows),
    ...validateStories(doc.stories ?? [], doc.flows, doc.meta),
    ...validateLocales(doc),
  ]

  for (const version of duplicates(doc.versions.map((entry) => entry.version))) {
    issues.push({ path: 'versions', message: `duplicate version "${version}"` })
  }

  for (const [index, entry] of doc.versions.entries()) {
    if (entry.snapshot && typeof entry.snapshot === 'object') {
      for (const issue of validateFlows(entry.snapshot.flows, null)) {
        issues.push({ ...issue, path: `versions[${index}].snapshot.${issue.path}` })
      }
    }
  }
  return issues
}

export function safeParseFeatureMap(raw: unknown): ParseResult<FeatureMapDocument> {
  const parsed = parseWith(FeatureMapDocumentSchema, raw)
  if (!parsed.ok) return parsed
  const issues = validateDocument(parsed.value)
  return issues.length > 0 ? { ok: false, issues } : parsed
}

export function parseFeatureMap(raw: unknown): FeatureMapDocument {
  const result = safeParseFeatureMap(raw)
  if (!result.ok) throw new FeatureMapValidationError(result.issues)
  return result.value
}
