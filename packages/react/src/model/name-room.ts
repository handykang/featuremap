import type { FlowDirection } from './canvas-layout'
import { createBoardPlanner, NO_LABEL, phoneMetrics, tightMetrics, turnSize, type Board, type Grid, type LabelSpace } from './board-plan'
import { ARROW_LENGTH, LABEL_MARGIN, labelRoom } from './channel-gaps'
import { ARROW_LENGTH_PER_SCALE, BREATHING_ROOM } from './label-room'
import { labelScaleAt } from './label-size'
import { LABEL_LINES, linesOfLabel, measureLabel, TIGHT_LABEL_LINES } from './label-text'
import type { Size } from './minimap'
import { chooseOpeningView, zoomToFit } from './opening-view'

export interface RoomRequest {
  roomy: Board
  usual: Board
  area: Size
  countNames: (grid: Grid, board: Board, scale: number) => number
}

export interface NamedBoard {
  board: Board
  scale: number
}

interface NamePlan {
  index: number
  space: LabelSpace
}

interface SortedNames {
  beside: NamePlan[]
  below: NamePlan[]
}

type Shown = ReadonlyMap<number, LabelSpace>

const MOST_RETRIES = 24
const MOST_SPARE_SIDE = 48
const SECOND_COLUMN_ROOM = 102

function largestThat(count: number, isFine: (count: number) => boolean): number {
  let low = 0
  let high = count
  while (low < high) {
    const middle = Math.ceil((low + high) / 2)
    if (isFine(middle)) low = middle
    else high = middle - 1
  }
  return low
}

const lengthOf = (space: LabelSpace, direction: FlowDirection) => turnSize(space, direction).width
const breadthOf = (space: LabelSpace, direction: FlowDirection) => turnSize(space, direction).height

function spaceFor(lines: readonly string[], scale: number): LabelSpace {
  const { width, height } = measureLabel(lines)
  const around = BREATHING_ROOM * 2
  return { lines, width: (width + around) * scale, height: (height + around) * scale, arrowLength: ARROW_LENGTH_PER_SCALE * scale }
}

function spaceBesideLine({ lines, width, height }: LabelSpace): LabelSpace {
  return { lines, width, height: height - LABEL_MARGIN, arrowLength: 0 }
}

const spaceForHidden = (lines: readonly string[]): LabelSpace => ({ ...spaceFor(lines, 1), arrowLength: ARROW_LENGTH })

function isSameBoard(a: Board, b: Board): boolean {
  return a.plan.metrics === b.plan.metrics && a.labels.every((space, index) => space === b.labels[index])
}

function secondCardStart({ plan }: Board): number {
  return plan.metrics.padTop + Math.max(...plan.lanes.map(({ rows }) => rows.starts[1] ?? 0))
}

export function giveNamesRoom(usualGrid: Grid, { roomy, usual, area, countNames }: RoomRequest): NamedBoard {
  const { edges, direction } = usualGrid
  const metrics = direction === 'downward' ? phoneMetrics(usualGrid.metrics) : usualGrid.metrics
  const grid = { ...usualGrid, metrics }
  const { width: cardWidth } = turnSize({ width: metrics.nodeWidth, height: metrics.nodeHeight }, direction)
  const openingOf = ({ content }: Board) => chooseOpeningView(turnSize(content, direction), area, cardWidth, direction)
  const scaleOf = (board: Board) => labelScaleAt(openingOf(board).zoom)
  const scale = scaleOf(usual)
  const zoom = zoomToFit(turnSize(usual.content, direction), area)
  const visible = turnSize({ width: area.width / zoom, height: area.height / zoom }, direction)
  const bands = usual.places.map(({ band }) => band)
  const limit = {
    width: Math.max(usual.content.width, visible.width),
    height: Math.max(usual.content.height, visible.height),
    secondCard: openingOf(usual).kind === 'two-columns' ? metrics.nodeHeight + SECOND_COLUMN_ROOM : Infinity,
  }
  const isWithin = (board: Board) =>
    board.content.width <= limit.width && board.content.height <= limit.height && secondCardStart(board) <= limit.secondCard

  const shortenUntilWithin = (): LabelSpace[] => {
    const labels = [...roomy.labels]
    const widestFirst = labels
      .map((space, index) => ({ index, saving: breadthOf(space, direction) - breadthOf(usual.labels[index] ?? space, direction) }))
      .filter(({ saving }) => saving > 0)
      .sort((a, b) => b.saving - a.saving)
    const planBoard = createBoardPlanner(grid)
    const isEnough = () => isWithin(planBoard(labels.map(({ lines }) => spaceForHidden(lines)), bands))
    const shorten = ({ index }: { index: number }) => {
      labels[index] = usual.labels[index] ?? NO_LABEL
    }
    const needed = widestFirst.findIndex((name) => {
      if (isEnough()) return true
      shorten(name)
      return false
    })
    for (const { index } of widestFirst.slice(0, needed < 0 ? undefined : needed)) {
      const shortest = labels[index] ?? NO_LABEL
      const edge = edges[index]
      const choices = [roomy.labels[index], edge && spaceForHidden(linesOfLabel(edge, LABEL_LINES)), shortest]
      choices.some((choice) => {
        labels[index] = choice ?? NO_LABEL
        return isEnough()
      })
    }
    return labels
  }

  const canBeBelow = (index: number, space: LabelSpace) => {
    const isInFirstGap = edges[index]?.from.row === 0
    const secondCard = metrics.padTop + metrics.nodeHeight + labelRoom(breadthOf(space, direction), space.arrowLength)
    return lengthOf(space, direction) <= metrics.nodeWidth && (!isInFirstGap || secondCard <= limit.secondCard)
  }
  const sortNames = (lines: ReadonlyArray<readonly string[]>): SortedNames => {
    const names = lines.flatMap((own, index) => (own.length > 0 ? [{ index, space: spaceFor(own, scale) }] : []))
    const isDrop = ({ index }: NamePlan) => usual.plan.routes[index]?.kind === 'drop'
    return {
      beside: names.filter((name) => !isDrop(name)).sort((a, b) => lengthOf(a.space, direction) - lengthOf(b.space, direction)),
      below: names
        .filter((name) => isDrop(name) && canBeBelow(name.index, name.space))
        .sort((a, b) => breadthOf(a.space, direction) - breadthOf(b.space, direction)),
    }
  }

  const besideLines = ({ beside, below }: SortedNames): SortedNames => {
    const move = (names: readonly NamePlan[]) => names.map(({ index, space }) => ({ index, space: spaceBesideLine(space) }))
    return direction === 'downward' ? { beside: move(beside), below } : { beside, below: move(below) }
  }

  const labels = shortenUntilWithin()
  const hidden = labels.map(({ lines }) => spaceForHidden(lines))
  const names = sortNames(labels.map(({ lines }) => lines))
  const tightNames = direction === 'sideways' ? sortNames(edges.map((edge) => linesOfLabel(edge, TIGHT_LABEL_LINES))) : null
  const nameCount = labels.filter(({ lines }) => lines.length > 0).length

  const planWith = (own: Grid) => {
    const planBoard = createBoardPlanner(own)
    const boardWith = (shown: Shown) => planBoard(hidden.map((space, index) => shown.get(index) ?? space), bands)
    const isFitting = (shown: Shown) => isWithin(boardWith(shown))
    const fill = ({ beside, below }: SortedNames): Map<number, LabelSpace> => {
      const showing = (list: readonly NamePlan[]) => new Map(list.map(({ index, space }) => [index, space]))
      const besideCount = largestThat(beside.length, (count) => isFitting(showing(beside.slice(0, count))))
      const shownBeside = beside.slice(0, besideCount)
      const belowCount = largestThat(below.length, (count) => isFitting(showing([...shownBeside, ...below.slice(0, count)])))
      const shown = showing([...shownBeside, ...below.slice(0, belowCount)])
      const left = [...beside.slice(besideCount), ...below.slice(belowCount)].slice(0, MOST_RETRIES)
      for (const { index, space } of left) {
        const tight = tightNames?.beside.find((name) => name.index === index)?.space
        const fitting = [space, ...(tight ? [tight] : [])].find((choice) => isFitting(new Map(shown).set(index, choice)))
        if (fitting) shown.set(index, fitting)
      }
      return shown
    }
    const fillTight = (tight: SortedNames) => {
      const shown = fill(tight)
      const usualBreaks = [...names.beside, ...names.below].filter(({ index }) => shown.has(index))
      const withUsualBreaks = (count: number) => new Map([...shown, ...usualBreaks.slice(0, count).map(({ index, space }) => [index, space] as const)])
      return withUsualBreaks(largestThat(usualBreaks.length, (count) => isFitting(withUsualBreaks(count))))
    }
    const fills = [
      () => new Map<number, LabelSpace>(),
      () => fill(names),
      () => fill(besideLines(names)),
      ...(tightNames ? [() => fillTight(tightNames), () => fillTight(besideLines(tightNames))] : []),
    ]
    return fills.map((fillBoard) => ({ grid: own, plan: () => boardWith(fillBoard()) }))
  }

  const spare = direction === 'downward' ? Math.min(limit.height - usual.content.height, MOST_SPARE_SIDE) : 0
  const plans = [
    { grid: usualGrid, plan: () => roomy },
    ...planWith(grid),
    ...planWith({ ...grid, metrics: tightMetrics(metrics) }),
    ...(spare > 0 ? planWith({ ...grid, metrics: { ...metrics, padBottom: metrics.padBottom + spare } }) : []),
  ]
  const tried: Board[] = []
  let best = { board: usual, count: -1 }
  for (const { grid: own, plan } of plans) {
    const board = plan()
    if (tried.some((other) => isSameBoard(other, board))) continue
    tried.push(board)
    const count = isWithin(board) ? countNames(own, board, scaleOf(board)) : -1
    if (count > best.count) best = { board, count }
    if (best.count === nameCount) break
  }
  return { board: best.board, scale: scaleOf(best.board) }
}
