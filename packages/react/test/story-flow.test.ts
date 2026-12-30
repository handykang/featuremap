import type { CardChange, EdgeChange, Flow, Story } from '@featuremap/schema/browser'
import { StorySchema } from '@featuremap/schema/browser'
import { describe, expect, it } from 'vitest'
import {
  findStop,
  isUnmappedLink,
  listStoryFlows,
  numbersInStory,
  savedStorySteps,
  sourceCardId,
  stopOf,
  storyToFlow,
  viewModelOfStory,
  withoutUnmappedLinks,
  withStoryChanges,
  type StoryFlow,
} from '../src/model/story-flow'
import { formatStoryJson } from '../src/model/storyline'
import { cardKey, edgeDiffKey, type VersionViewModel } from '../src/model/versions'

const FLOWS: Flow[] = [
  {
    id: 'browse',
    title: 'Browse',
    cards: [
      { id: 'list', title: 'List', cover: 'web', position: { col: 5, row: 5 }, views: { web: { image: 'web.png' }, phone: { image: 'phone.png' } } },
      { id: 'detail', title: 'Detail', cover: 'web', views: { web: { image: 'web.png' } } },
    ],
    edges: [{ from: 'list', to: 'detail', label: 'open' }],
  },
  { id: 'order', title: 'Order', cards: [{ id: 'cart', title: 'Cart' }], edges: [] },
]
const STORY: Story = {
  id: 'first-order',
  title: 'First order',
  steps: [{ card: 'list' }, { card: 'detail', column: 'phone' }, { card: 'list', column: 'phone' }, { card: 'cart' }],
}

function storyFlow(): StoryFlow {
  const made = storyToFlow(STORY, FLOWS)
  if (!made) throw new Error('every card of the story exists')
  return made
}

function viewModelWith(overrides: Partial<VersionViewModel> = {}): VersionViewModel {
  const nothing = new Map<string, never>()
  return {
    targetVersion: '2.0.0',
    targetLabel: '2.0.0',
    baseVersion: '1.0.0',
    baseLabel: '1.0.0',
    isDiffEnabled: true,
    targetFlows: FLOWS,
    baseFlows: [],
    diff: null,
    diffSummary: { flows: { added: 0, removed: 0, changed: 0 }, cards: { added: 0, removed: 0, changed: 0 }, edges: { added: 0, removed: 0, changed: 0 } },
    flowChangesById: nothing,
    cardChangesByKey: nothing,
    edgeChangesByKey: nothing,
    baseCardsByKey: nothing,
    removedCardsByFlow: nothing,
    useChangesByKey: nothing,
    removedUsesByFlow: nothing,
    ...overrides,
  }
}

describe('storyToFlow', () => {
  it('gives a repeated card one place per step and leads each place back to the original card', () => {
    const { flow, stops } = storyFlow()

    expect(new Set(flow.cards.map(({ id }) => id)).size).toBe(4)
    expect(flow.cards.map(({ id }) => sourceCardId(id))).toEqual(['list', 'detail', 'list', 'cart'])
    expect(stops.map(({ step, flowId, cardId }) => [step, flowId, cardId])).toEqual([
      [1, 'browse', 'list'],
      [2, 'browse', 'detail'],
      [3, 'browse', 'list'],
      [4, 'order', 'cart'],
    ])
  })

  it('leaves the cards of the map as they are', () => {
    const before = structuredClone(FLOWS)

    storyFlow()

    expect(FLOWS).toEqual(before)
  })

  it('takes the name of a link from the map and marks a step the map does not connect', () => {
    const made = storyFlow()
    const { flow } = made
    const isUnmapped = flow.edges.map(({ from, to, label }) => isUnmappedLink(made, edgeDiffKey(flow.id, from, to, label)))

    expect(flow.edges.map(({ label }) => label)).toEqual(['open', undefined, undefined])
    expect(isUnmapped).toEqual([false, true, true])
    expect(withoutUnmappedLinks(made).edges).toEqual([flow.edges[0]])
  })

  it('shows the column of the step, or the cover of the card when that column has no image', () => {
    expect(storyFlow().flow.cards.map(({ cover }) => cover)).toEqual(['web', 'web', 'phone', undefined])
  })

  it('leaves out a story whose card is not in this version', () => {
    const [browse] = FLOWS

    expect(listStoryFlows([STORY, { id: 'look', title: 'Look', steps: [{ card: 'list' }] }], [browse!]).map(({ story }) => story.id)).toEqual(['look'])
  })
})

describe('finding a step', () => {
  it.each([
    ['the step that was asked for', 'list', 3, 3],
    ['the first one without a step', 'list', undefined, 1],
    ['the first one when the step is another card', 'list', 2, 1],
    ['nothing when the card is not in the story', 'other', 1, undefined],
  ])('gives %s', (_, cardId, step, found) => {
    expect(findStop(storyFlow(), cardId, step)?.step).toBe(found)
  })

  it('does not take a card of the map for a step', () => {
    expect(stopOf(storyFlow(), 'list')).toBeUndefined()
    expect(stopOf(null, 'list')).toBeUndefined()
  })
})

describe('marks on the steps', () => {
  it('shows the number of a picked card on every step that has it', () => {
    const numbers = numbersInStory(storyFlow(), new Map([[cardKey('browse', 'list'), 7]]))

    expect([...numbers.keys()].map((key) => sourceCardId(key.split('\u0000')[1]!))).toEqual(['list', 'list'])
    expect([...numbers.values()]).toEqual([7, 7])
  })

  it('shows the changes of the original cards and links, and counts a repeated card once', () => {
    const change: CardChange = { flowId: 'browse', id: 'list', title: 'List', type: 'changed' }
    const edgeChange: EdgeChange = { from: 'list', to: 'detail', label: 'open', type: 'added' }
    const made = storyFlow()
    const viewModel = viewModelWith({
      cardChangesByKey: new Map([[cardKey('browse', 'list'), change]]),
      edgeChangesByKey: new Map([[edgeDiffKey('browse', 'list', 'detail', 'open'), edgeChange]]),
    })

    const shown = viewModelOfStory(made, viewModel)

    expect(made.stops.map(({ id }) => shown.cardChangesByKey.get(cardKey(made.flow.id, id))?.type)).toEqual(['changed', undefined, 'changed', undefined])
    expect([...shown.edgeChangesByKey.values()]).toEqual([edgeChange])
    expect(withStoryChanges([made], viewModel).get(made.flow.id)?.cards).toEqual([change])
  })
})

it('previews every step with the original id and the image of the step', () => {
  const steps = savedStorySteps(storyFlow(), viewModelWith())

  expect(steps.map(({ id, card }) => [id, card.id, card.cover])).toEqual([
    ['list', 'list', 'web'],
    ['detail', 'detail', 'web'],
    ['list', 'list', 'phone'],
    ['cart', 'cart', undefined],
  ])
})

describe('the JSON of a picked storyline', () => {
  it.each([[['list', 'cart']], [['list']]])('can be saved in the map as it is: %s', (ids) => {
    const picked = savedStorySteps(storyFlow(), viewModelWith()).filter(({ id }, index, all) => ids.includes(id) && all.findIndex((step) => step.id === id) === index)

    const story = StorySchema.parse(JSON.parse(formatStoryJson(picked)))

    expect(story.steps).toEqual(ids.map((card) => ({ card })))
    expect(story.title).toBe(ids.length === 1 ? 'List' : 'List → Cart')
  })
})
