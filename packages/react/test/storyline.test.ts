import type { Card, Edge, Meta } from '@featuremap/schema/browser'
import { describe, expect, it } from 'vitest'
import { isPublicUrl } from '../src/model/public-url'
import { formatStoryMarkdown } from '../src/model/story-markdown'
import {
  buildStoryPanels,
  extendStory,
  findPath,
  listStoryColumns,
  storyEdges,
  storyVersionLabel,
  togglePick,
  type StoryPanel,
  type StoryStep,
} from '../src/model/storyline'
import type { VersionViewModel } from '../src/model/versions'

const EDGES: Edge[] = [
  { from: 'a', to: 'b', label: 'open' },
  { from: 'b', to: 'c' },
  { from: 'c', to: 'd', label: 'pay' },
  { from: 'a', to: 'x' },
  { from: 'x', to: 'a' },
]

const WEB = { key: 'web', label: 'Web', short: 'W', kind: 'web' } as const
const MOBILE = { key: 'mobile', label: 'Mobile', short: 'M', kind: 'web' } as const
const META = { columns: [WEB, MOBILE] } as unknown as Meta
const OPTIONS = {
  meta: META,
  columnKey: null,
  isShowingChanges: true,
  isShowingBefore: true,
  targetVersion: '2.0.0',
  baseVersion: '1.0.0',
}

function cardOf(id: string, image?: string): Card {
  return { id, title: `Card ${id}`, ...(image ? { views: { web: { image } } } : {}) }
}

function stepOf(card: Card, overrides: Partial<StoryStep> = {}): StoryStep {
  return { id: card.id, flowId: 'f', key: `f/${card.id}`, card, baseCard: undefined, changeType: undefined, ...overrides }
}

describe('picking cards', () => {
  it('adds a card at the end and takes it out again', () => {
    expect(togglePick(['a', 'b'], 'c')).toEqual(['a', 'b', 'c'])
    expect(togglePick(['a', 'b', 'c'], 'b')).toEqual(['a', 'c'])
  })

  it('finds the shortest way along the arrows, even with loops', () => {
    expect(findPath(EDGES, 'x', 'd')).toEqual(['x', 'a', 'b', 'c', 'd'])
    expect(findPath(EDGES, 'd', 'a')).toBeNull()
  })

  it.each([
    ['fills in the cards between', ['a'], 'd', ['a', 'b', 'c', 'd']],
    ['keeps earlier picks in place', ['c', 'a'], 'd', ['c', 'a', 'b', 'd']],
    ['adds only the card when no arrow leads there', ['d'], 'a', ['d', 'a']],
    ['starts with the card when nothing is picked', [], 'c', ['c']],
  ])('%s', (_, story, target, expected) => {
    expect(extendStory(story, target, EDGES)).toEqual(expected)
  })
})

describe('storyEdges', () => {
  it('forgets a removed arrow but keeps the ones of removed cards', () => {
    const flowOf = (ids: string[], edges: Edge[]) => ({ id: 'f', title: 'F', cards: ids.map((id) => cardOf(id)), edges })
    const edges = storyEdges({
      targetFlows: [flowOf(['a', 'c'], [])],
      baseFlows: [flowOf(['a', 'gone', 'c'], [{ from: 'a', to: 'c' }, { from: 'a', to: 'gone' }])],
    } as unknown as VersionViewModel)

    expect(edges).toEqual([{ from: 'a', to: 'gone' }])
  })
})

describe('storyline panels', () => {
  it('numbers the cards and carries the condition to the next one', () => {
    const panels = buildStoryPanels(['a', 'b', 'd'].map((id) => stepOf(cardOf(id, `${id}.png`))), EDGES, OPTIONS)

    expect(panels.map(({ number }) => number)).toEqual([1, 2, 3])
    expect(panels.map(({ next }) => next)).toEqual([
      { label: 'open', isConnected: true },
      { label: undefined, isConnected: false },
      null,
    ])
  })

  it('puts the old and new image side by side only when the image changed', () => {
    const changed = stepOf(cardOf('a', 'new.png'), { baseCard: cardOf('a', 'old.png'), changeType: 'changed' })
    const sameImage = stepOf(cardOf('b', 'same.png'), { baseCard: cardOf('b', 'same.png'), changeType: 'changed' })
    const added = stepOf(cardOf('c', 'c.png'), { changeType: 'added' })
    const panels = buildStoryPanels([changed, sameImage, added], EDGES, OPTIONS)

    expect(panels.map(({ frames }) => frames.map(({ image, caption }) => [image, caption]))).toEqual([
      [['old.png', 'v1.0.0'], ['new.png', 'v2.0.0']],
      [['same.png', undefined]],
      [['c.png', undefined]],
    ])
  })

  it('hides the change marks when they are off', () => {
    const added = stepOf(cardOf('a'), { changeType: 'added' })
    const [panel] = buildStoryPanels([added], EDGES, { ...OPTIONS, isShowingChanges: false })

    expect(panel?.status).toBeUndefined()
  })

  it('offers only the screen columns that have an image', () => {
    expect(listStoryColumns([stepOf(cardOf('a', 'a.png'))], META)).toEqual([WEB])
    expect(listStoryColumns([stepOf(cardOf('a'))], META)).toEqual([])
  })

  const onlyMobile: Card = { id: 'm', title: 'M', views: { mobile: { image: 'm-mobile.png' } } }

  it('takes the image each step has, and only the chosen column once one is chosen', () => {
    const steps = [stepOf(cardOf('a', 'a.png')), stepOf(onlyMobile)]
    const imagesOf = (columnKey: string | null) =>
      buildStoryPanels(steps, EDGES, { ...OPTIONS, columnKey }).map(({ frames }) => frames[0]?.image ?? frames[0]?.emptyText)

    expect(imagesOf(null)).toEqual(['a.png', 'm-mobile.png'])
    expect(imagesOf('web')).toEqual(['a.png', 'Not in this column'])
  })

  it('never puts images of two different columns side by side', () => {
    const [panel] = buildStoryPanels([stepOf(onlyMobile, { baseCard: cardOf('m', 'm-web.png'), changeType: 'changed' })], EDGES, OPTIONS)

    expect(panel?.frames.map(({ image }) => image)).toEqual(['m-mobile.png'])
  })
})

describe('storyline markdown', () => {
  const panelOf = (number: number, overrides: Partial<StoryPanel> = {}): StoryPanel => ({
    number,
    title: `Step ${number}`,
    code: undefined,
    status: undefined,
    frames: [{ image: `shots/${number}.png`, caption: undefined, emptyText: 'No image' }],
    next: null,
    ...overrides,
  })
  const format = (panels: StoryPanel[], storyUrl: string | null = null) =>
    formatStoryMarkdown({
      name: 'Shop',
      versionLabel: storyVersionLabel('2.0.0', '1.0.0'),
      panels,
      panelsPerRow: 3,
      imageWidth: 260,
      imageUrl: (image) => `https://example.com/${image}`,
      storyUrl,
    })

  it('names the version and links back to the storyline', () => {
    const [heading] = format([panelOf(1)], 'https://example.com/?story=a(1)').split('\n')

    expect(heading).toBe('**Shop** v1.0.0 → v2.0.0 · [Open storyline](https://example.com/?story=a%281%29)')
  })

  it('writes full image addresses and starts a new row when it gets long', () => {
    const rows = format([1, 2, 3, 4].map((number) => panelOf(number))).split('\n').filter((line) => line.startsWith('|'))

    expect(rows).toHaveLength(5)
    expect(rows[2]).toContain('<img src="https://example.com/shots/1.png" width="260" alt="1. Step 1">')
    expect(new Set(rows.map((row) => row.replace(/<img[^>]*>/g, '').split('|').length))).toEqual(new Set([5]))
  })
})

describe('isPublicUrl', () => {
  it.each([
    ['https://handy.github.io/featuremap/a.webp', true],
    ['https://localhost.run/a.png', true],
    ['https://10.example.com/a.png', true],
    ['http://93.184.216.34/a.png', true],
    ['http://localhost:4173/a.png', false],
    ['http://127.0.0.1/a.png', false],
    ['http://192.168.0.4/a.png', false],
    ['http://172.20.1.1/a.png', false],
    ['http://[::1]/a.png', false],
    ['http://[::ffff:127.0.0.1]/a.png', false],
    ['http://localhost./a.png', false],
    ['http://macbook/a.png', false],
    ['http://macbook.local/a.png', false],
    ['data:image/png;base64,AAAA', false],
    ['shots/a.png', false],
  ])('%s → %s', (url, expected) => {
    expect(isPublicUrl(url)).toBe(expected)
  })
})
