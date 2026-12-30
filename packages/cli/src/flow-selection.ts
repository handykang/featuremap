import { findUse, listEntryCards, listExitCards, withTranslations, type FeatureMapDocument, type Flow, type FlowUse } from '@featuremap/schema'
import { assertKnown } from './capture/plan.js'

export interface LeftOut {
  storylines: string[]
  replays: string[]
  uses: string[]
}

export interface IncludedFlow {
  id: string
  title: string
}

export interface FlowSelection {
  document: FeatureMapDocument
  includedFlows: IncludedFlow[]
  leftOut: LeftOut
}

export function listCardIds({ flows }: Pick<FeatureMapDocument, 'flows'>): Set<string> {
  return new Set(flows.flatMap(({ cards }) => cards.map(({ id }) => id)))
}

function split<T extends { id: string; steps: ReadonlyArray<{ card: string }> }>(journeys: readonly T[], cardIds: ReadonlySet<string>) {
  const staysInside = ({ steps }: T) => steps.every(({ card }) => cardIds.has(card))
  return { kept: journeys.filter(staysInside), leftOut: journeys.filter((journey) => !staysInside(journey)).map(({ id }) => id) }
}

function listVersionFlows({ flows, versions }: FeatureMapDocument): Flow[][] {
  return [flows, ...versions.flatMap(({ snapshot }) => (typeof snapshot === 'object' ? [snapshot.flows] : []))]
}

function describeUse(flow: Flow, use: { id: string; flow: string }): string {
  return `${use.flow} (${use.id} in ${flow.id})`
}

function withoutUsesOutside(flow: Flow, flowIds: ReadonlySet<string>): Flow {
  const { uses = [] } = flow
  const kept = uses.filter((use) => flowIds.has(use.flow))
  if (kept.length === uses.length) return flow
  const { uses: _uses, ...rest } = flow
  const isKept = (id: string) => {
    const use = findUse(flow, id)
    return !use || kept.includes(use)
  }
  return { ...rest, ...(kept.length > 0 ? { uses: kept } : {}), edges: flow.edges.filter(({ from, to }) => isKept(from) && isKept(to)) }
}

function withSameEnds(flow: Flow, before: readonly Flow[], after: readonly Flow[]): Flow {
  if (!flow.uses) return flow
  const keepEnds = (use: FlowUse): FlowUse => {
    const [source, reduced] = [before, after].map((flows) => flows.find(({ id }) => id === use.flow))
    if (!source || !reduced || source === reduced) return use
    const changedEnd = (listCards: typeof listEntryCards | typeof listExitCards) => {
      const [card, ...others] = listCards(use, source)
      const isSame = listCards(use, reduced).join() === card
      return others.length === 0 && !isSame ? card : undefined
    }
    const [enter, exit] = [changedEnd(listEntryCards), changedEnd(listExitCards)]
    return { ...use, ...(enter !== undefined ? { enter } : {}), ...(exit !== undefined ? { exit } : {}) }
  }
  return { ...flow, uses: flow.uses.map(keepEnds) }
}

export function selectFlows(document: FeatureMapDocument, flowIds: readonly string[]): FlowSelection {
  if (flowIds.length === 0) return { document, includedFlows: [], leftOut: { storylines: [], replays: [], uses: [] } }
  assertKnown('flow', flowIds, document.flows.map(({ id }) => id), 'build')
  const versionFlows = listVersionFlows(document)
  const chosen = versionFlows.flat().filter(({ id }) => flowIds.includes(id))
  const selectedIds = new Set([...flowIds, ...chosen.flatMap(({ uses = [] }) => uses.map(({ flow }) => flow))])
  const pick = (flows: readonly Flow[]) => {
    const picked = flows.filter(({ id }) => selectedIds.has(id)).map((flow) => withoutUsesOutside(flow, selectedIds))
    return picked.map((flow) => withSameEnds(flow, flows, picked))
  }
  const includedFlows = [...selectedIds]
    .filter((id) => !flowIds.includes(id))
    .map((id) => ({ id, title: versionFlows.flat().find((flow) => flow.id === id)?.title ?? id }))
  const usesOutside = versionFlows
    .flat()
    .filter(({ id }) => selectedIds.has(id))
    .flatMap((flow) => (flow.uses ?? []).filter((use) => !selectedIds.has(use.flow)).map((use) => describeUse(flow, use)))
  const flows = pick(document.flows)
  const cardIds = listCardIds({ flows })
  const stories = split(document.stories ?? [], cardIds)
  const replays = split(document.replays ?? [], cardIds)
  const { stories: _stories, replays: _replays, locales, ...rest } = document
  const selected: FeatureMapDocument = {
    ...rest,
    flows,
    versions: document.versions.map((entry) =>
      typeof entry.snapshot === 'object' ? { ...entry, snapshot: { flows: pick(entry.snapshot.flows) } } : entry,
    ),
    ...(stories.kept.length > 0 ? { stories: stories.kept } : {}),
    ...(replays.kept.length > 0 ? { replays: replays.kept } : {}),
  }
  return {
    document: withTranslations(selected, locales),
    includedFlows,
    leftOut: { storylines: stories.leftOut, replays: replays.leftOut, uses: [...new Set(usesOutside)] },
  }
}
