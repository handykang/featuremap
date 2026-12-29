import { readFileSync } from 'node:fs'
import path from 'node:path'
import type { Flow } from '@featuremap/schema/browser'
import { describe, expect, it } from 'vitest'
import { computeCanvasLayout, type FlowDirection } from '../src/model/canvas-layout'
import { WIDE_CARD } from '../src/model/card-shape'
import { LABEL_STEPS, labelStepAt, listFittingSteps } from '../src/model/label-steps'
import { findCrowdedLabels, flowOf, randomFlow, type Cell, type Link } from './layout-problems'

const FONT_SIZE = 12
const DIRECTIONS: FlowDirection[] = ['sideways', 'downward']
const SHOWN_STEPS = LABEL_STEPS.filter(({ scale }) => Number.isFinite(scale))
const layoutOf = (flow: Flow, direction: FlowDirection) => computeCanvasLayout([flow], new Map(), 'orthogonal', WIDE_CARD, direction)

describe('the size of the names on the lines', () => {
  it('stays readable on the screen at every zoom that shows them', () => {
    for (let zoom = 0.25; zoom < 1; zoom += 0.01) {
      const size = FONT_SIZE * zoom * LABEL_STEPS[labelStepAt(zoom)]!.scale
      expect(size).toBeGreaterThanOrEqual(9.5)
      expect(size).toBeLessThanOrEqual(12.5)
    }
  })

  it('is the same in the styles', () => {
    const css = readFileSync(path.resolve(process.cwd(), 'packages/react/src/styles.css'), 'utf8')
    const scales = [...css.matchAll(/data-label-step="(\d+)"\] \[data-fits\] \{ scale: ([\d.]+); \}/g)].map(([, step, scale]) => [Number(step), Number(scale)])
    const hidingSteps = [...css.matchAll(/data-label-step="(\d+)"\] \[data-fits\]:not\(\[data-fits~="(\d+)"\]\)/g)].map(([, step, fit]) => [Number(step), Number(fit)])

    expect(scales).toEqual(SHOWN_STEPS.slice(1).map(({ scale }, index) => [index + 1, scale]))
    expect(hidingSteps).toEqual(LABEL_STEPS.slice(1).map((_, index) => [index + 1, index + 1]))
  })

  it('never hides a name again while zooming in', () => {
    for (const room of [1, 1.7, 2.2, 4]) {
      const steps = listFittingSteps(room).split(' ').map(Number)
      expect(steps).toEqual(steps.map((_, index) => index))
    }
  })
})

describe.each(DIRECTIONS)('the names on the lines, %s', (direction) => {
  it('cover no card, no turn, no other line and no other name at any size', () => {
    const problems = Array.from({ length: 80 }, (_, seed) => seed + 1).flatMap((seed) => {
      const layout = layoutOf(randomFlow(seed), direction)
      return SHOWN_STEPS.flatMap(({ scale }) => findCrowdedLabels(layout, scale)).map((problem) => `${seed}: ${problem}`)
    })

    expect(problems).toEqual([])
  })

  it('all have room when the whole of a plain flow is on the screen', () => {
    const cells = Array.from({ length: 14 }, (_, card): Cell => [`c${card}`, card % 5, Math.floor(card / 5)])
    const links = cells.slice(1).map(([id], index): Link => [index % 5 === 4 ? `c${index - 4}` : `c${index}`, id, '책 고르기'])

    expect(Math.min(...layoutOf(flowOf('flow', cells, links), direction).edges.map(({ labelRoom }) => labelRoom))).toBeGreaterThanOrEqual(2)
  })
})

describe('the names on a phone', () => {
  const linesOf = (label: string, cells: Cell[], links: Link[]) =>
    layoutOf(flowOf('flow', cells, links), 'downward').edges.find((edge) => edge.label === label)!.labelLines

  it.each([
    ['below', [['a', 0, 0], ['b', 1, 0]]],
    ['beside', [['a', 0, 0], ['b', 0, 1]]],
  ] as Array<[string, Cell[]]>)('keep a short name in one line and a long one in two: %s', (_, cells) => {
    for (const label of ['책 다시 찾기', 'Go to cart']) expect(linesOf(label, cells, [['a', 'b', label]])).toEqual([label])
    for (const label of ['책을 돌려주고 의견을 쓴 다음 책장 보기', 'Return the book and write a short review']) {
      expect(linesOf(label, cells, [['a', 'b', label]])).toHaveLength(2)
    }
  })

  it.each([2, 3])('keep to two lines when %i lines reach the same card', (count) => {
    const cells: Cell[] = [['a', 0, 0], ['b', 0, 1], ['c', 0, 2], ['end', 1, 1]]
    const names = ['책을 돌려주고 의견 쓰기', '책장에서 다시 고르기', '알림을 보고 바로 빌리기']
    const links = names.slice(0, count).map((name, index): Link => [cells[index]![0], 'end', name])

    for (const name of names.slice(0, count)) expect(linesOf(name, cells, links)!.length).toBeLessThanOrEqual(2)
  })
})
