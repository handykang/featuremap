import type { Card, Column, Meta } from '@featuremap/schema/browser'
import { describe, expect, it } from 'vitest'
import { listImageColumns, pickCover } from '../src/model/cover'

const DESIGN: Column = { key: 'design', label: 'Design', kind: 'figma' }
const APP: Column = { key: 'app', label: 'App', kind: 'app' }
const WEB: Column = { key: 'web', label: 'Web', kind: 'web' }
const META = { frame: 'desktop', columns: [DESIGN, WEB, APP] } as unknown as Meta

function cardWith(columns: readonly string[], overrides: Partial<Card> = {}): Card {
  return { id: 'card', title: 'Card', views: Object.fromEntries(columns.map((key) => [key, { image: `${key}.png` }])), ...overrides }
}
const EVERY = ['design', 'web', 'app']

describe('pickCover', () => {
  it.each([
    ['the column the reader chose wins', cardWith(EVERY, { cover: 'web' }), { columnKey: 'design', stepColumnKey: 'app', isPhone: true }, 'design.png'],
    ['then the column of the storyline step', cardWith(EVERY, { cover: 'web' }), { stepColumnKey: 'design', isPhone: true }, 'design.png'],
    ['then the cover of the card', cardWith(EVERY, { cover: 'design' }), { isPhone: true }, 'design.png'],
    ['then the phone screen on a phone', cardWith(EVERY), { isPhone: true }, 'app.png'],
    ['then the web screen', cardWith(EVERY), {}, 'web.png'],
    ['then the first column with an image', cardWith(['app', 'design']), {}, 'design.png'],
    ['skips a step column without an image', cardWith(['web'], { cover: 'web' }), { stepColumnKey: 'app' }, 'web.png'],
    ['skips a cover without an image', cardWith(['app'], { cover: 'web' }), {}, 'app.png'],
    ['ignores a chosen column the map does not have', cardWith(EVERY), { columnKey: 'gone' }, 'web.png'],
  ])('%s', (_, card, choice, image) => {
    expect(pickCover(card, META, choice)).toMatchObject({ status: 'image', image })
  })

  it('keeps the chosen column even when it has no image', () => {
    expect(pickCover(cardWith(['web']), META, { columnKey: 'app' })).toEqual({ status: 'notInColumn', column: APP, view: undefined })
  })

  it.each([
    ['notCaptured', cardWith([])],
    ['notCaptured', cardWith([], { views: undefined })],
    ['notCaptured', cardWith([], { views: { web: null, app: null } })],
    ['notApplicable', cardWith([], { views: { design: null, web: null, app: null } })],
    ['guide', cardWith([], { kind: 'guide', views: { design: null, web: null, app: null } })],
  ] as const)('says %s when there is no image at all', (status, card) => {
    expect(pickCover(card, META)).toMatchObject({ status, column: WEB })
    expect(pickCover(card, META, { columnKey: 'app' })).toMatchObject({ status, column: APP })
  })

  it('shows the image of a guide card that has one', () => {
    expect(pickCover(cardWith(['web'], { kind: 'guide' }), META)).toMatchObject({ status: 'image' })
  })
})

it('lists the columns with at least one image in map order', () => {
  expect(listImageColumns([cardWith(['app']), cardWith(['design'])], META)).toEqual([DESIGN, APP])
})
