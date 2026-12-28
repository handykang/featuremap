import {
  findScenarioEdge,
  listCardChecks,
  listCurrentScenarios,
  loadChecks,
  summarizeCardChecks,
  type CardCheck,
  type Checks,
  type ChecksSummary,
  type EdgeCandidate,
  type FeatureMapDocument,
  type QueryMatch,
  type QueryResult,
  type Scenario,
  type ScenarioEdge,
} from '@featuremap/schema'
import type { CliIo } from './io.js'

type UnlinkedEdge = Exclude<ScenarioEdge, { status: 'linked' }>

export interface ChecksReport {
  scenarios: number
  runs: number
  unlinkedScenarios: Array<{ scenario: string; from: string; to: string; edge: UnlinkedEdge }>
}

export interface CheckedQueryMatch extends QueryMatch {
  checks: CardCheck[]
}

export interface CheckedQueryResult extends QueryResult {
  checks: ChecksSummary
  matches: CheckedQueryMatch[]
}

export async function loadChecksOption(files: string[] | undefined, doc: FeatureMapDocument, io: CliIo): Promise<Checks | undefined> {
  return files && loadChecks(files, doc, io.cwd)
}

function staysOnCard({ from, to }: Scenario): boolean {
  return from === to
}

export function reportChecks({ scenarios, runs }: Checks, doc: FeatureMapDocument): ChecksReport {
  const current = listCurrentScenarios(scenarios)
  return {
    scenarios: current.length,
    runs: runs.length,
    unlinkedScenarios: current.flatMap((scenario) => {
      const edge = findScenarioEdge(scenario, doc)
      const needsNoWarning = edge.status === 'linked' || (edge.status === 'missing' && staysOnCard(scenario))
      return needsNoWarning ? [] : [{ scenario: scenario.id, from: scenario.from, to: scenario.to, edge }]
    }),
  }
}

export function describeChecks({ scenarios, runs }: ChecksReport): string {
  return `checks: ${scenarios} scenario${scenarios === 1 ? '' : 's'}, ${runs} run${runs === 1 ? '' : 's'}\n`
}

export function describeCandidates(candidates: readonly EdgeCandidate[]): string {
  return candidates.map(({ label, surface }) => `${label ? `"${label}"` : '(no label)'}${surface ? ` (${surface})` : ''}`).join(', ')
}

export function describeEdgeWarnings({ unlinkedScenarios }: ChecksReport): string {
  const lines = unlinkedScenarios.map(({ scenario, from, to, edge }) => {
    const reason = edge.status === 'missing' ? 'no edge' : `${edge.candidates.length} edges: ${describeCandidates(edge.candidates)}`
    return `    ${scenario}: ${from} -> ${to}, ${reason}\n`
  })
  return lines.length === 0 ? '' : `! these scenarios do not point to exactly one edge of the map:\n${lines.join('')}`
}

export function addChecks(result: QueryResult, checks: Checks, doc: FeatureMapDocument): CheckedQueryResult {
  const checksByCard = new Map(result.matches.map(({ id }) => [id, listCardChecks(id, checks, doc)]))
  return {
    ...result,
    checks: summarizeCardChecks([...checksByCard.values()].flat()),
    matches: result.matches.map((match) => ({ ...match, checks: checksByCard.get(match.id) ?? [] })),
  }
}
