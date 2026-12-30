import type {
  CardChange,
  ChecksSummary,
  EdgeChange,
  FeatureMapDiff,
  FieldChange,
  FieldChanges,
  FlowChange,
  JudgedCheck,
  QueryLink,
  QueryMatch,
  QueryResult,
  QueryUse,
  UseChange,
} from '@featuremap/schema'
import { describeCandidates, describeStaleFiles, describeUnknownFreshness, type CheckedQueryResult } from './checks.js'

function show(value: unknown): string {
  if (value === undefined) return '_(none)_'
  if (value === null) return '`null`'
  if (typeof value === 'string') return `"${value}"`
  return `\`${JSON.stringify(value)}\``
}

function fieldLines(changes: FieldChanges | undefined, indent: string): string[] {
  return Object.entries(changes ?? {}).map(
    ([field, change]) => `${indent}- \`${field}\`: ${show(change.before)} → ${show(change.after)}`,
  )
}

function viewLines(views: Record<string, FieldChange<unknown>> | undefined, indent: string): string[] {
  return Object.entries(views ?? {}).flatMap(([column, change]) => {
    const before = (change.before ?? {}) as Record<string, unknown>
    const after = (change.after ?? {}) as Record<string, unknown>
    if (change.before == null || change.after == null) {
      return [`${indent}- \`${column}\`: ${show(change.before)} → ${show(change.after)}`]
    }
    const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])].sort()
    return keys
      .filter((key) => JSON.stringify(before[key]) !== JSON.stringify(after[key]))
      .map((key) => `${indent}- \`${column}.${key}\`: ${show(before[key])} → ${show(after[key])}`)
  })
}

function cardLines(change: CardChange): string[] {
  const heading = `- **${change.type}** \`${change.id}\` ${change.title}`
  if (change.type !== 'changed') return [heading]
  const sections: Array<[string, string[]]> = [
    ['fields', fieldLines(change.fields, '    ')],
    ['lifecycle', fieldLines(change.lifecycle, '    ')],
    ['conditions (5W1H)', fieldLines(change.conditions, '    ')],
    ['views', viewLines(change.views, '    ')],
    ['agent', fieldLines(change.agent, '    ')],
  ]
  return [
    heading,
    ...sections.filter(([, lines]) => lines.length > 0).flatMap(([name, lines]) => [`  - ${name}`, ...lines]),
  ]
}

function edgeLine(change: EdgeChange): string {
  const label = change.label ? ` "${change.label}"` : ''
  return `- **${change.type}** \`${change.from}\` → \`${change.to}\`${label}`
}

function useLines(change: UseChange): string[] {
  return [`- **${change.type}** \`${change.id}\` (flow \`${change.flow}\`)`, ...fieldLines(change.fields, '    ')]
}

function flowLines(flow: FlowChange): string[] {
  return [
    `### ${flow.type === 'changed' ? '' : `${flow.type}: `}${flow.title} (\`${flow.id}\`)`,
    '',
    ...fieldLines(flow.fields, ''),
    ...(flow.cards.length > 0 ? ['**Cards**', '', ...flow.cards.flatMap(cardLines), ''] : []),
    ...(flow.uses ? ['**Reused flows**', '', ...flow.uses.flatMap(useLines), ''] : []),
    ...(flow.edges.length > 0 ? ['**Edges**', '', ...flow.edges.map(edgeLine), ''] : []),
  ]
}

export function formatDiffMarkdown(from: string, to: string, diff: FeatureMapDiff): string {
  const { summary } = diff
  const count = (c: { added: number; removed: number; changed: number }) =>
    `+${c.added} / -${c.removed} / ~${c.changed}`
  const lines = [
    `# featuremap diff: ${from} → ${to}`,
    '',
    `- flows: ${count(summary.flows)}`,
    `- cards: ${count(summary.cards)}`,
    `- edges: ${count(summary.edges)}`,
    ...(summary.uses ? [`- reused flows: ${count(summary.uses)}`] : []),
    '',
  ]
  if (diff.flows.length === 0) return `${[...lines, 'No changes.'].join('\n')}\n`
  return `${[...lines, ...diff.flows.flatMap(flowLines)].join('\n').replace(/\n{3,}/g, '\n\n').trimEnd()}\n`
}

function describeRunShare({ scenarios, withCurrentRun, passed, failed, blocked }: ChecksSummary): string {
  const results = withCurrentRun === 0 ? '' : ` (${passed} passed, ${failed} failed, ${blocked} blocked)`
  return `scenarios with a run of their current version: ${withCurrentRun}/${scenarios}${results}`
}

function describeStaleShare({ withCurrentRun, stale, unknownFreshness }: ChecksSummary): string[] {
  if (withCurrentRun === 0) return []
  return [`runs that are stale because the code changed after them: ${stale}${unknownFreshness > 0 ? ` (cannot tell for ${unknownFreshness})` : ''}`]
}

function freshnessNote({ freshness }: JudgedCheck): string[] {
  if (freshness?.status === 'stale') return [`**stale**, the code changed after this run: ${describeStaleFiles(freshness.files)}`]
  if (freshness?.status === 'unknown') return [`cannot tell whether the code changed after this run: ${describeUnknownFreshness(freshness)}`]
  return []
}

function edgeNote({ edge }: JudgedCheck): string[] {
  if (edge.status === 'linked') return edge.label ? [`edge: "${edge.label}"`] : []
  if (edge.status === 'missing') return ['edge: none on the map']
  return [`edge: one of ${describeCandidates(edge.candidates)}`]
}

function describeRunPlace({ environment, build }: { environment?: string; build?: string }): string {
  const parts = [environment, build && `build ${build}`].filter(Boolean)
  return parts.length > 0 ? ` (${parts.join(', ')})` : ''
}

function checkLines(check: JudgedCheck): string[] {
  const { earlierRun } = check
  const details = [
    ...(check.given ? [`given: ${check.given}`] : []),
    `expected: ${check.expected}`,
    ...(check.actual ? [`actual: ${check.actual}`] : []),
    ...(check.reason ? [`reason: ${check.reason}`] : []),
    ...(check.ranAt ? [`ran at: ${check.ranAt}${describeRunPlace(check)}`] : []),
    ...freshnessNote(check),
    ...edgeNote(check),
    ...(earlierRun
      ? [
          `earlier version ${earlierRun.scenarioVersion}: ${earlierRun.result} at ${earlierRun.ranAt}${describeRunPlace(earlierRun)}`,
          ...(earlierRun.given ? [`earlier given: ${earlierRun.given}`] : []),
          `earlier action: ${earlierRun.from} → ${earlierRun.to}: ${earlierRun.action}`,
          `earlier expected: ${earlierRun.expected}`,
          `earlier actual: ${earlierRun.actual}`,
          ...(earlierRun.reason ? [`earlier reason: ${earlierRun.reason}`] : []),
        ]
      : []),
  ]
  return [`- **${check.verdict}** \`${check.id}\` (version ${check.version}) → ${check.to}: ${check.action}`, ...details.map((line) => `  - ${line}`)]
}

function describeLink({ card, flow, use, label }: QueryLink): string {
  const place = use === undefined ? '' : `${card === undefined ? '' : ' in '}reused flow ${flow} (${use})`
  return `${card ?? ''}${place}${label ? ` ("${label}")` : ''}`
}

function useLine({ flowId, id, flow, flowTitle, subtitle, enter, exit }: QueryUse): string {
  const ends = [...(enter ? [`enter at ${enter.join(', ')}`] : []), ...(exit ? [`leave from ${exit.join(', ')}`] : [])]
  return `- ${flowId} → \`${id}\` reuses flow \`${flow}\` (${flowTitle})${subtitle ? `: ${subtitle}` : ''}${ends.length > 0 ? `; ${ends.join(', ')}` : ''}`
}

function matchLines(match: QueryMatch & { checks?: JudgedCheck[] }): string[] {
  const conditions = match.conditions
  const lines = [`## ${match.title} (\`${match.id}\`) — ${match.flowTitle}`]
  if (match.subtitle) lines.push(match.subtitle)
  if (match.step !== undefined) lines.push(`- step: ${match.step}${match.column ? ` (${match.column})` : ''}`)
  if (match.lifecycle) {
    const parts = Object.entries(match.lifecycle).map(([key, value]) => `${key}=${value}`)
    lines.push(`- lifecycle: ${parts.join(', ')}`)
  }
  if (conditions) {
    if (conditions.who) lines.push(`- who: ${conditions.who.join(', ')}`)
    for (const key of ['when', 'where', 'what', 'why', 'how', 'ifBlocked'] as const) {
      if (conditions[key]) lines.push(`- ${key}: ${conditions[key]}`)
    }
  }
  if (match.agent?.routes) lines.push(`- routes: ${match.agent.routes.join(', ')}`)
  if (match.agent?.codeRefs) lines.push(`- code: ${match.agent.codeRefs.join(', ')}`)
  if (match.agent?.guards) lines.push(`- guards: ${match.agent.guards.join(', ')}`)
  if (match.agent?.testRefs) lines.push(`- tests: ${match.agent.testRefs.join(', ')}`)
  if (match.from) lines.push(`- from: ${match.from.map(describeLink).join(', ')}`)
  if (match.to) lines.push(`- to: ${match.to.map(describeLink).join(', ')}`)
  if (match.usedIn) lines.push(`- this flow is also used in: ${match.usedIn.map(({ flow, use }) => `${flow} (${use})`).join(', ')}`)
  if (match.note) lines.push(`- note: ${match.note}`)
  if (match.checks && match.checks.length > 0) lines.push('', '### Checks', ...match.checks.flatMap(checkLines))
  return [...lines, '']
}

export function formatQueryMarkdown(result: QueryResult | CheckedQueryResult): string {
  const header = `# featuremap query: ${result.total} card${result.total === 1 ? '' : 's'}`
  const share = 'checks' in result ? ['', describeRunShare(result.checks), ...describeStaleShare(result.checks)] : []
  const uses = result.uses ? ['', 'Reused flows:', ...result.uses.map(useLine)] : []
  return `${[header, ...share, ...uses, '', ...result.matches.flatMap(matchLines)].join('\n').trimEnd()}\n`
}
