import { withTranslations, type FeatureMapDocument, type Flow } from '@featuremap/schema'
import { assertKnown } from './capture/plan.js'

export interface LeftOut {
  storylines: string[]
  replays: string[]
}

export interface FlowSelection {
  document: FeatureMapDocument
  leftOut: LeftOut
}

export function listCardIds({ flows }: Pick<FeatureMapDocument, 'flows'>): Set<string> {
  return new Set(flows.flatMap(({ cards }) => cards.map(({ id }) => id)))
}

function split<T extends { id: string; steps: ReadonlyArray<{ card: string }> }>(journeys: readonly T[], cardIds: ReadonlySet<string>) {
  const staysInside = ({ steps }: T) => steps.every(({ card }) => cardIds.has(card))
  return { kept: journeys.filter(staysInside), leftOut: journeys.filter((journey) => !staysInside(journey)).map(({ id }) => id) }
}

export function selectFlows(document: FeatureMapDocument, flowIds: readonly string[]): FlowSelection {
  if (flowIds.length === 0) return { document, leftOut: { storylines: [], replays: [] } }
  assertKnown('flow', flowIds, document.flows.map(({ id }) => id), 'build')
  const pick = (flows: readonly Flow[]) => flows.filter(({ id }) => flowIds.includes(id))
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
    leftOut: { storylines: stories.leftOut, replays: replays.leftOut },
  }
}
