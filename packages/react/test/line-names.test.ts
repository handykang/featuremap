import type { Flow } from '@featuremap/schema/browser'
import { describe, expect, it } from 'vitest'
import { makeSizedMap, type MapSize } from '../../../tools/viewer-map/sample/sized-map.mjs'
import { computeCanvasLayout, type CanvasLayout, type FlowDirection } from '../src/model/canvas-layout'
import { WIDE_CARD } from '../src/model/card-shape'
import { labelScaleAt } from '../src/model/label-size'
import { computeContentBounds } from '../src/model/minimap'
import { chooseOpeningView, zoomToFit } from '../src/model/opening-view'
import { findCrowdedLabels, findProblems, flowOf, randomFlow, type Cell, type Link } from './layout-problems'

const FONT_SIZE = 12
const DIRECTIONS: FlowDirection[] = ['sideways', 'downward']
const DESKTOP = { width: 1168, height: 708 }
const PHONE = { width: 358, height: 604 }
const AREAS = { sideways: DESKTOP, downward: PHONE }
const SHOWN_SCALES = [0.3, 0.36, 0.42, 0.5, 0.58, 0.7, 0.85].map(labelScaleAt)

const layoutOf = (flows: Flow[], direction: FlowDirection, area = AREAS[direction]) =>
  computeCanvasLayout(flows, new Map(), 'orthogonal', WIDE_CARD, direction, area)
const openingOf = (layout: CanvasLayout, direction: FlowDirection, area = AREAS[direction]) =>
  chooseOpeningView(computeContentBounds(layout.lanes, layout), area, WIDE_CARD.width, direction)

describe('the size of the names on the lines', () => {
  it('stays readable on the screen at every zoom', () => {
    for (let zoom = 0.1; zoom < 1; zoom += 0.01) {
      const size = FONT_SIZE * zoom * labelScaleAt(zoom)
      expect(size).toBeGreaterThanOrEqual(9.59)
      expect(size).toBeLessThanOrEqual(12)
    }
  })

  it('takes less of the map the further it is zoomed in, so a shown name is never hidden again', () => {
    for (let zoom = 0.1; zoom < 1; zoom += 0.01) expect(labelScaleAt(zoom + 0.01)).toBeLessThanOrEqual(labelScaleAt(zoom))
  })
})

const ZOOM_IN_0_3_0: Array<[size: MapSize, lang: 'ko' | 'en', sideways: number, downward: number]> = [
  [5, 'ko', 0.58, 0.36],
  [8, 'ko', 0.57, 0.35],
  [14, 'ko', 0.57, 0.31],
  [22, 'ko', 0.42, 0.5],
  [47, 'ko', 0.3, 0.5],
  [5, 'en', 0.56, 0.35],
  [8, 'en', 0.54, 0.35],
  [14, 'en', 0.54, 0.31],
  [22, 'en', 0.42, 0.5],
  [47, 'en', 0.3, 0.5],
]

describe.each(ZOOM_IN_0_3_0)('a map of %i cards, %s', (size, lang, sideways, downward) => {
  const { flows } = makeSizedMap(size, lang)

  it.each([
    ['sideways', sideways],
    ['downward', downward],
  ] as const)('opens with cards at least as large as in 0.3.0 and names most lines, %s', (direction, zoomBefore) => {
    const layout = layoutOf(flows, direction)
    const { zoom } = openingOf(layout, direction)
    const shown = layout.edges.filter(({ labelRoom }) => labelRoom >= labelScaleAt(zoom))

    expect(zoom).toBeGreaterThanOrEqual(zoomBefore)
    expect(shown.length).toBeGreaterThanOrEqual(layout.edges.length * 0.6)
    expect([...findProblems(layout), ...findCrowdedLabels(layout, labelScaleAt(zoom))]).toEqual([])
  })
})

describe.each(DIRECTIONS)('the names on the lines, %s', (direction) => {
  it.each([1, 21, 41, 61])('cover no card, no arrow, no turn, no other line and no other name at any size, 20 maps from number %i', (firstSeed) => {
    const problems = Array.from({ length: 20 }, (_, index) => firstSeed + index).flatMap((seed) => {
      const layout = layoutOf([randomFlow(seed)], direction)
      return [...findProblems(layout), ...SHOWN_SCALES.flatMap((scale) => findCrowdedLabels(layout, scale))].map((problem) => `${seed}: ${problem}`)
    })

    expect(problems).toEqual([])
  })
})

describe('the names on a computer', () => {
  it.each([
    ['wide', { width: 1700, height: 500 }],
    ['tall', { width: 500, height: 1100 }],
    ['small', { width: 300, height: 300 }],
  ])('never make the whole map smaller than it is without names in a %s window', (_, area) => {
    const zoomOf = (layout: CanvasLayout) => zoomToFit(computeContentBounds(layout.lanes, layout), area)
    const smaller = Array.from({ length: 40 }, (__, seed) => seed + 1).filter((seed) => {
      const flows = [randomFlow(seed)]
      const plain = computeCanvasLayout(flows, new Map(), 'orthogonal', WIDE_CARD, 'sideways')
      return zoomOf(layoutOf(flows, 'sideways', area)) < zoomOf(plain)
    })

    expect(smaller).toEqual([])
  })
})

describe('the names on a phone', () => {
  const linesOf = (label: string, cells: Cell[], links: Link[]) =>
    layoutOf([flowOf('flow', cells, links)], 'downward').edges.find((edge) => edge.label === label)!.labelLines

  const LONG = ['책을 돌려주고 의견을 쓴 다음 책장 보기', 'Return the book and write a short review']
  const BELOW: Cell[] = [['a', 0, 0], ['b', 1, 0]]
  const BESIDE: Cell[] = [['a', 0, 0], ['b', 0, 1], ['c', 1, 0], ['d', 2, 0], ['e', 3, 0], ['f', 4, 0], ['g', 5, 0]]

  it.each([
    ['below', BELOW],
    ['beside', BESIDE],
  ])('keep a short name in one line and a long one in two: %s', (_, cells) => {
    for (const label of ['책 다시 찾기', 'Go to cart']) expect(linesOf(label, cells, [['a', 'b', label]])).toEqual([label])
    for (const label of LONG) expect(linesOf(label, cells, [['a', 'b', label]])).toHaveLength(2)
  })

  it.each([2, 3])('keep to two lines when %i lines reach the same card', (count) => {
    const cells: Cell[] = [['a', 0, 0], ['b', 0, 1], ['c', 0, 2], ['end', 1, 1]]
    const names = ['책을 돌려주고 의견 쓰기', '책장에서 다시 고르기', '알림을 보고 바로 빌리기']
    const links = names.slice(0, count).map((name, index): Link => [cells[index]![0], 'end', name])

    for (const name of names.slice(0, count)) expect(linesOf(name, cells, links)!.length).toBeLessThanOrEqual(2)
  })
})
