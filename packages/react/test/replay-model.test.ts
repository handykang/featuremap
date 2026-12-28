import { describe, expect, it } from 'vitest'
import { computeCanvasLayout } from '../src/model/canvas-layout'
import { jumpHalfway } from '../src/model/replay-easing'
import { pointerAt } from '../src/model/replay-pointer'
import { pointsOfPath, pointsUpTo, routeThroughCards, walkRoute } from '../src/model/replay-route'
import { buildReplayTrack, focusAt, frameReplay, placeScreen, pointerScale, sceneAt } from '../src/model/replay-scene'
import { neighborSpeed, resolveReplayShortcut } from '../src/model/replay-shortcuts'
import {
  buildReplayTimeline,
  formatClock,
  INTRO_SECONDS,
  momentAt,
  neighborStepTime,
  OUTRO_SECONDS,
  stepProgress,
  TRAVEL_SECONDS,
} from '../src/model/replay-timeline'
import { makeReplayDocument, REPLAY } from './replay-fixture'

const timeline = buildReplayTimeline(REPLAY.steps)
const layout = computeCanvasLayout(makeReplayDocument().flows, new Map())
const track = buildReplayTrack(REPLAY, layout)!
const STAGE = { width: 1200, height: 800 }
const travel = timeline.segments.find(({ kind }) => kind === 'travel')!

describe('replay timeline', () => {
  it('plays steps at their own length and shortens waiting between cards', () => {
    expect(timeline.segments.map(({ kind }) => kind)).toEqual(['intro', 'step', 'wait', 'step', 'travel', 'step', 'outro'])
    expect(timeline.duration).toBeCloseTo(INTRO_SECONDS + 2 + 0.2 + 2.8 + TRAVEL_SECONDS + 3 + OUTRO_SECONDS)
  })

  it.each([-1, 0, 3, travel.start, travel.end, timeline.duration, 999])('never leaves the recording at %s seconds', (time) => {
    const { videoTime, step } = momentAt(timeline, time)

    expect(videoTime).toBeGreaterThanOrEqual(0)
    expect(videoTime).toBeLessThanOrEqual(12)
    expect(REPLAY.steps[step]).toBeDefined()
  })

  it('never moves the recording backwards', () => {
    const times = Array.from({ length: 200 }, (_, index) => momentAt(timeline, (index / 199) * timeline.duration).videoTime)

    expect(times).toEqual([...times].sort((a, b) => a - b))
  })

  it.each([
    ['next from step 1', timeline.stepStarts[0]!, 1, 1],
    ['next during the opening view', 0, 1, 1],
    ['previous just after a step started', timeline.stepStarts[1]! + 0.2, -1, 0],
    ['previous well into a step restarts it', timeline.stepStarts[1]! + 2, -1, 1],
  ] as const)('goes to the right step: %s', (_, time, direction, step) => {
    expect(neighborStepTime(timeline, time, direction)).toBe(timeline.stepStarts[step])
  })

  it('ends after the last step and starts before the first', () => {
    expect(neighborStepTime(timeline, timeline.stepStarts[2]!, 1)).toBe(timeline.duration)
    expect(neighborStepTime(timeline, 0.5, -1)).toBe(0)
  })

  it('fills one step at a time', () => {
    const at = timeline.stepStarts[1]!

    expect([0, 1, 2].map((step) => stepProgress(timeline, step, at))).toEqual([1, 0, 0])
    expect(stepProgress(timeline, 2, timeline.duration)).toBe(1)
  })

  it.each([[0, '0:00'], [59.6, '1:00'], [125, '2:05'], [-3, '0:00']])('writes %s seconds as %s', (seconds, text) => {
    expect(formatClock(seconds)).toBe(text)
  })
})

describe('replay pointer', () => {
  it('waits at the last press, then glides to the next one', () => {
    expect(pointerAt(REPLAY.steps, 1, 2.2).position).toEqual({ x: 0.2, y: 0.4 })
    expect(pointerAt(REPLAY.steps, 1, 3).position.x).toBeCloseTo(0.6)
  })

  it('shows the press only right after it happened', () => {
    expect([1.4, 1.6, 3].map((time) => pointerAt(REPLAY.steps, 0, time).pressProgress !== null)).toEqual([false, true, false])
  })

  it.each([
    [2.9, null],
    [3.5, { kind: 'text', text: '가나' }],
    [4.8, { kind: 'text', text: '가나다라' }],
  ])('shows the typed text so far at %s seconds', (time, input) => {
    expect(pointerAt(REPLAY.steps, 1, time).input).toEqual(input)
  })

  it.each([
    ['before typing', 1, 2.9, true],
    ['while typing', 1, 3.5, false],
    ['resting where the typed text is', 2, 9.2, false],
    ['on the way to the next press', 2, 9.7, true],
  ])('keeps the cursor off the typed text: %s', (_, step, time, isVisible) => {
    expect(pointerAt(REPLAY.steps, step, time).isCursorVisible).toBe(isVisible)
  })

  it.each([[760, 1], [600, 600 / 760], [356, 0.65]])('fits the pointer to a %s px wide screen', (width, scale) => {
    expect(pointerScale(width)).toBeCloseTo(scale)
  })

  it('counts the chosen files and then hides them', () => {
    expect(pointerAt(REPLAY.steps, 2, 10.5).input).toEqual({ kind: 'files', first: 'a.jpg', more: 2 })
    expect(pointerAt(REPLAY.steps, 2, 11.9).input).toBeNull()
  })
})

describe('replay route', () => {
  it('keeps right angles between cards', () => {
    const [route] = track.routes
    const corners = layout.edges[0]!.path.match(/Q [\d.]+ [\d.]+/g)

    expect(route!.isConnected).toBe(true)
    expect(corners).toHaveLength(2)
    expect(route!.connection.at(0)!.y).toBeLessThan(route!.connection.at(-1)!.y)
  })

  it('walks a connection backwards when the flow goes back', () => {
    const [login, home] = track.stops
    const [there] = routeThroughCards(layout, [login!, home!])
    const [back] = routeThroughCards(layout, [home!, login!])

    expect(back!.connection).toEqual([...there!.connection].reverse())
  })

  it('turns a right angle when the cards are not connected', () => {
    const cards = ['help', 'home'].map((id) => layout.nodes.find((node) => node.card.id === id)!)
    const [route] = routeThroughCards(layout, cards)

    expect(route!.isConnected).toBe(false)
    expect(route!.connection.slice(1).every((point, index) => point.x === route!.connection[index]!.x || point.y === route!.connection[index]!.y)).toBe(true)
  })

  it('starts at the first card and arrives at the next', () => {
    const [route] = track.routes

    expect(walkRoute(route!, 0).position).toEqual(route!.connection[0])
    expect(walkRoute(route!, 1).position.x).toBeCloseTo(route!.connection.at(-1)!.x)
  })

  it.each(['M 0 0 L 10 0', 'M 0 0 C 0 5, 10 5, 10 0', 'M 0 0 L 2 0 Q 10 0 10 0'])('reads the ends of %s', (path) => {
    const points = pointsOfPath(path)

    expect(points[0]).toEqual({ x: 0, y: 0 })
    expect(points.at(-1)).toEqual({ x: 10, y: 0 })
  })

  it.each([[0, 0], [5, 5], [99, 10]])('stops after %s on a 10 long line', (distance, x) => {
    expect(pointsUpTo([{ x: 0, y: 0 }, { x: 10, y: 0 }], distance).at(-1)).toEqual({ x, y: 0 })
  })
})

describe('replay scene', () => {
  const framing = frameReplay(track, STAGE)
  const sceneAtTime = (time: number, ease?: typeof jumpHalfway) => sceneAt(track, framing, momentAt(timeline, time), ease)

  it('is missing when a card is not on the canvas', () => {
    const [first] = REPLAY.steps
    expect(buildReplayTrack({ ...REPLAY, steps: [{ ...first!, card: 'gone' }] }, layout)).toBeNull()
  })

  it.each([
    ['desktop', { width: 1200, height: 800 }],
    ['video', { width: 1280, height: 720 }],
    ['phone', { width: 390, height: 792 }],
    ['small phone', { width: 320, height: 520 }],
  ])('keeps the screen window above its card and inside a %s stage', (_, stage) => {
    const fitted = frameReplay(track, stage)
    const { camera, anchor } = sceneAt(track, fitted, momentAt(timeline, timeline.stepStarts[0]! + 1))
    const { x, y } = placeScreen(fitted, camera, anchor)

    expect(x).toBeGreaterThanOrEqual(0)
    expect(x + fitted.screen.width).toBeLessThanOrEqual(stage.width)
    expect(y).toBeGreaterThanOrEqual(0)
    expect(y + fitted.screen.height).toBeLessThan(fitted.cardTop)
  })

  it.each([
    ['wide', STAGE, 92],
    ['laptop', { width: 1440, height: 760 }, 92],
    ['phone', { width: 390, height: 760 }, 128],
  ])('keeps the next card above the replay bar while the current one is shown: %s', (_, stage, barRoom) => {
    const [current, next] = track.stops
    const { camera } = sceneAt(track, frameReplay(track, stage), momentAt(timeline, travel.start - 0.01))

    expect(next!.y).toBeGreaterThan(current!.y)
    expect(camera.y + (next!.y + next!.height) * camera.zoom).toBeLessThanOrEqual(stage.height - barRoom + 1)
  })

  it('moves the camera without a jump between any two frames', () => {
    const cameras = Array.from({ length: Math.floor(timeline.duration * 60) }, (_, frame) => sceneAtTime(frame / 60).camera)
    const steps = cameras.slice(1).map(({ x, y }, index) => Math.hypot(x - cameras[index]!.x, y - cameras[index]!.y))

    expect(Math.max(...steps)).toBeLessThan(40)
  })

  it('draws the walked line only up to the dot', () => {
    const scene = sceneAtTime((travel.start + travel.end) / 2)

    expect(scene.trails.at(-1)!.at(-1)).toEqual(scene.dot)
  })

  it('jumps from card to card when motion is reduced', () => {
    const quarter = sceneAtTime(travel.start + TRAVEL_SECONDS * 0.4, jumpHalfway)
    const later = sceneAtTime(travel.start + TRAVEL_SECONDS * 0.6, jumpHalfway)

    expect(quarter.camera).toEqual(sceneAtTime(travel.start - 0.1).camera)
    expect(later.dot.x).toBeCloseTo(sceneAtTime(travel.end + 0.1).dot.x)
  })

  it('fades the rest of the map in the intro and lights the walked cards at the end', () => {
    expect(focusAt(momentAt(timeline, 0))).toEqual({ others: 0, stops: 0 })
    expect(focusAt(momentAt(timeline, timeline.duration))).toEqual({ others: 1, stops: 0 })
  })
})

describe('replay shortcuts', () => {
  const press = (init: Partial<KeyboardEvent>) =>
    resolveReplayShortcut({ key: '', code: '', metaKey: false, ctrlKey: false, altKey: false, isComposing: false, defaultPrevented: false, ...init })

  it.each([
    [{ key: ' ' }, 'toggle'],
    [{ key: 'ㅏ', code: 'KeyK' }, 'toggle'],
    [{ key: 'ArrowLeft' }, 'previous-step'],
    [{ key: 'ArrowRight' }, 'next-step'],
    [{ key: 'Escape' }, 'close'],
    [{ key: 'ArrowRight', metaKey: true }, null],
    [{ key: 'x' }, null],
  ])('reads %o as %s', (init, shortcut) => {
    expect(press(init)).toBe(shortcut)
  })

  it.each([[1, 1, 1.5], [2, 1, 2], [0.5, -1, 0.5]] as const)('changes speed %s by %s to %s', (from, direction, to) => {
    expect(neighborSpeed([0.5, 1, 1.5, 2], from, direction)).toBe(to)
  })
})
