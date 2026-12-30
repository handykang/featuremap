import { listCardLinks, type Card, type CardChange, type EdgeChange, type Flow, type FlowChange, type LocalizedEdge, type Story } from '@featuremap/schema/browser'
import { linkBetween, resolveStory, type StoryStep } from './storyline'
import { cardKey, edgeKeyIn, type VersionViewModel } from './versions'

const MARK = '\u001f'
const STORY_FLOW_PREFIX = `story${MARK}`
const STEPS_PER_ROW = 4

export interface StoryStop {
  id: string
  step: number
  flowId: string
  cardId: string
}

export interface StoryFlow {
  story: Story
  flow: Flow
  stops: readonly StoryStop[]
  sourceEdgeKeys: ReadonlyMap<string, string>
}

export interface StoryPlace {
  flowId: string
  cardId: string
  step?: number
}

export function storyFlowId(storyId: string): string {
  return `${STORY_FLOW_PREFIX}${storyId}`
}

export function isStoryFlowId(flowId: string): boolean {
  return flowId.startsWith(STORY_FLOW_PREFIX)
}

export function sourceCardId(cardId: string): string {
  const [source = cardId] = cardId.split(MARK)
  return source
}

export function hasEveryCard(flows: readonly Flow[], { steps }: { steps: ReadonlyArray<{ card: string }> }): boolean {
  const cardIds = new Set(flows.flatMap(({ cards }) => cards.map(({ id }) => id)))
  return steps.every(({ card }) => cardIds.has(card))
}

function withStepCover(card: Card, column: string | undefined): Card {
  return column !== undefined && card.views?.[column]?.image ? { ...card, cover: column } : card
}

export function storyToFlow(story: Story, flows: readonly Flow[]): StoryFlow | null {
  const placed = story.steps.flatMap(({ card: cardId, column }, index) => {
    const home = flows.find(({ cards }) => cards.some(({ id }) => id === cardId))
    const card = home?.cards.find(({ id }) => id === cardId)
    if (!home || !card) return []
    const stop: StoryStop = { id: `${cardId}${MARK}${index + 1}`, step: index + 1, flowId: home.id, cardId }
    const position = { col: index % STEPS_PER_ROW, row: Math.floor(index / STEPS_PER_ROW) }
    return [{ stop, card: { ...withStepCover(card, column), id: stop.id, position } }]
  })
  if (placed.length < story.steps.length) return null

  const id = storyFlowId(story.id)
  const stops = placed.map(({ stop }) => stop)
  const mapLinks = listCardLinks(flows)
  const links = stops.slice(1).map((to, index) => {
    const from = stops[index]!
    const link = linkBetween(from.cardId, to.cardId, mapLinks)
    const { label, sourceLabel }: Partial<LocalizedEdge> = link?.edge ?? {}
    const name = { ...(label !== undefined ? { label } : {}), ...(sourceLabel !== undefined ? { sourceLabel } : {}) }
    return { edge: { from: from.id, to: to.id, ...name }, source: link }
  })
  return {
    story,
    flow: {
      id,
      title: story.title,
      ...(story.subtitle !== undefined ? { subtitle: story.subtitle } : {}),
      cards: placed.map(({ card }) => card),
      edges: links.map(({ edge }) => edge),
    },
    stops,
    sourceEdgeKeys: new Map(
      links.flatMap(({ edge, source }) =>
        source
          ? [[edgeKeyIn(id, edge), edgeKeyIn(source.flowId, source.edge)]]
          : [],
      ),
    ),
  }
}

export function listStoryFlows(stories: readonly Story[] | undefined, flows: readonly Flow[]): StoryFlow[] {
  return (stories ?? []).flatMap((story) => storyToFlow(story, flows) ?? [])
}

export function findStop({ stops }: StoryFlow, cardId: string, step?: number): StoryStop | undefined {
  const own = stops.filter((stop) => stop.cardId === cardId)
  return own.find((stop) => stop.step === step) ?? own[0]
}

export function stopOf(storyFlow: StoryFlow | null, id: string): StoryStop | undefined {
  return storyFlow?.stops.find((stop) => stop.id === id)
}

export function isUnmappedLink(storyFlow: StoryFlow | null, edgeKey: string): boolean {
  return storyFlow !== null && !storyFlow.sourceEdgeKeys.has(edgeKey)
}

export function withoutUnmappedLinks({ flow, sourceEdgeKeys }: StoryFlow): Flow {
  return { ...flow, edges: flow.edges.filter((edge) => sourceEdgeKeys.has(edgeKeyIn(flow.id, edge))) }
}

export function numbersInStory({ flow, stops }: StoryFlow, numberByKey: ReadonlyMap<string, number>): Map<string, number> {
  return new Map(
    stops.flatMap(({ id, flowId, cardId }) => {
      const number = numberByKey.get(cardKey(flowId, cardId))
      return number === undefined ? [] : [[cardKey(flow.id, id), number]]
    }),
  )
}

function changesOf<Change>(sources: Iterable<readonly [string, string]>, changes: ReadonlyMap<string, Change>): Map<string, Change> {
  return new Map(
    [...sources].flatMap(([key, source]) => {
      const change = changes.get(source)
      return change === undefined ? [] : [[key, change]]
    }),
  )
}

function cardChangesIn({ flow, stops }: StoryFlow, changes: ReadonlyMap<string, CardChange>): Map<string, CardChange> {
  return changesOf(stops.map(({ id, flowId, cardId }) => [cardKey(flow.id, id), cardKey(flowId, cardId)] as const), changes)
}

export function viewModelOfStory(storyFlow: StoryFlow, viewModel: VersionViewModel): VersionViewModel {
  const edgeChangesByKey: Map<string, EdgeChange> = changesOf(storyFlow.sourceEdgeKeys, viewModel.edgeChangesByKey)
  return {
    ...viewModel,
    targetFlows: [storyFlow.flow],
    cardChangesByKey: cardChangesIn(storyFlow, viewModel.cardChangesByKey),
    edgeChangesByKey,
    removedCardsByFlow: new Map(),
    useChangesByKey: new Map(),
    removedUsesByFlow: new Map(),
  }
}

export function withStoryChanges(storyFlows: readonly StoryFlow[], viewModel: VersionViewModel): ReadonlyMap<string, FlowChange> {
  const storyChanges = storyFlows.flatMap((storyFlow): Array<[string, FlowChange]> => {
    const { id, title } = storyFlow.flow
    const cards = [...new Set(cardChangesIn(storyFlow, viewModel.cardChangesByKey).values())]
    return cards.length > 0 ? [[id, { id, title, type: 'changed', cards, edges: [] }]] : []
  })
  return storyChanges.length > 0 ? new Map([...viewModel.flowChangesById, ...storyChanges]) : viewModel.flowChangesById
}

export function savedStorySteps({ story }: StoryFlow, viewModel: VersionViewModel): StoryStep[] {
  return resolveStory(story.steps.map(({ card }) => card), viewModel).map((step, index) => ({
    ...step,
    card: withStepCover(step.card, story.steps[index]?.column),
  }))
}
