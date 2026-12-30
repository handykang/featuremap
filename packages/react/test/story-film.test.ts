import { describe, expect, it } from 'vitest'
import type { Rect, Size } from '../src/model/minimap'
import { chooseAreas, chooseFilmShape, enlarge, momentAt, planFilm, sceneKey, settle, settledAt, type FilmInput } from '../src/model/story-film'
import type { StoryPanel } from '../src/model/storyline'
import { VIEWER_TEXT } from '../src/model/viewer-text'

const DESKTOP: Size = { width: 1440, height: 900 }
const PHONE: Size = { width: 780, height: 1688 }
const CENTER: Rect = { x: 0.35, y: 0.35, width: 0.3, height: 0.3 }

const panel = (number: number, changes: Partial<StoryPanel> = {}): StoryPanel => ({
  number,
  title: `Screen ${number}`,
  code: undefined,
  status: undefined,
  frames: [{ image: `${number}.png`, caption: undefined, emptyText: '' }],
  next: { label: `Press ${number}`, isConnected: true },
  ...changes,
})

const film = (changes: Partial<FilmInput> = {}) => {
  const panels = changes.panels ?? [panel(1), panel(2), panel(3, { next: null })]
  return planFilm({
    heading: 'Moa',
    versionLabel: 'v1.1.0',
    panels,
    imageSizes: new Map(panels.flatMap(({ frames }) => frames.flatMap(({ image }) => (image ? [[image, DESKTOP] as const] : [])))),
    areas: panels.map(() => ({ rect: CENTER, isChosen: false })),
    fallbackAspect: 1.6,
    speed: 'normal',
    measure: (text) => text.length * 8,
    label: VIEWER_TEXT.en,
    ...changes,
  })
}

describe('momentAt', () => {
  it('shows every screen once, in order, for the length the film says', () => {
    const plan = film()

    const shown = Array.from({ length: Math.round(plan.seconds * 10) }, (_, step) => momentAt(plan, step / 10).index)

    expect([...new Set(shown)]).toEqual([0, 1, 2])
    expect(shown).toEqual([...shown].sort())
    expect(plan.seconds).toBeCloseTo(3 * 2.2 + 0.6)
  })

  it('opens on the whole screen and then enlarges it', () => {
    expect(momentAt(film(), 0)).toMatchObject({ index: 0, zoom: 0, fade: 1, action: 0 })
    expect(momentAt(film(), settledAt(film(), 0))).toMatchObject({ index: 0, zoom: 1 })
  })

  it('names the next step just before it changes', () => {
    expect(momentAt(film(), 1).action).toBe(0)
    expect(momentAt(film(), 2.1).action).toBe(1)
  })

  it.each([
    { name: 'no line between the cards', next: { label: undefined, isConnected: false } },
    { name: 'the last screen', next: null },
  ])('names nothing for $name', ({ next }) => {
    const plan = film({ panels: [panel(1, { next })] })

    expect(plan.scenes[0]!.action).toBeNull()
    expect(momentAt(plan, 2.1).action).toBe(0)
  })

  it.each(['slow', 'normal', 'fast'] as const)('settles inside every scene at speed %s', (speed) => {
    const plan = film({ speed })

    expect(plan.scenes.map((_, index) => momentAt(plan, settledAt(plan, index)))).toEqual(
      plan.scenes.map((_, index) => expect.objectContaining({ index, fade: 1, zoom: 1 })),
    )
  })
})

describe('settle', () => {
  it.each([0, 1, 2])('never leaves paused screen %i half way through a change after the speed changes', (index) => {
    const slow = film({ speed: 'slow' })
    const fast = film({ speed: 'fast' })
    const sameShare = (settledAt(slow, index) / slow.sceneSeconds) * fast.sceneSeconds

    expect(momentAt(fast, settle(fast, sameShare))).toMatchObject({ index, fade: 1, zoom: 1 })
  })

  it('leaves a later moment of the scene alone', () => {
    expect(settle(film(), 3.5)).toBe(3.5)
  })
})

describe('planFilm', () => {
  it('gives before and after the same place side by side, with their versions', () => {
    const frames = ['old.png', 'new.png'].map((image, index) => ({ image, caption: `v1.${index}.0`, emptyText: '' }))

    const [scene] = film({ panels: [panel(1, { frames, status: 'changed', code: 'A1' })] }).scenes

    expect(scene!.stageTexts.map(({ text }) => text)).toEqual(['v1.0.0', 'v1.1.0'])
    expect(scene!.texts.map(({ text }) => text)).toEqual(['1', 'Moa v1.1.0', 'Screen 1', 'A1', 'Changed'])
    expect(scene!.pictures[0]!.box.width).toBe(scene!.pictures[1]!.box.width)
  })

  it('says why a picture is missing', () => {
    const { scenes } = film({ imageSizes: new Map() })

    expect(scenes[0]!.stageTexts.map(({ text }) => text).join(' ')).toBe(VIEWER_TEXT.en('imageFailed'))
    expect(scenes[0]!.pictures[0]).toMatchObject({ whole: null, enlarged: null })
  })

  const pair = panel(1, { frames: ['a.png', 'b.png'].map((image) => ({ image, caption: 'v1', emptyText: '' })) })
  const LONG_LABEL = 'Press the button that sorts every photo '.repeat(6)

  it.each([
    { name: 'a desktop screen', changes: {} },
    { name: 'a phone screen', changes: { panels: [panel(1)], imageSizes: new Map([['1.png', PHONE]]) } },
    { name: 'a phone screen among desktop screens', changes: { panels: [panel(1), panel(2)], imageSizes: new Map([['1.png', PHONE], ['2.png', DESKTOP]]) } },
    { name: 'before and after', changes: { panels: [pair] } },
    { name: 'a missing picture', changes: { imageSizes: new Map() } },
    { name: 'a long label', changes: { panels: [panel(1, { next: { label: LONG_LABEL, isConnected: true } })] } },
    { name: 'a long label on a phone screen', changes: { panels: [panel(1, { next: { label: LONG_LABEL, isConnected: true } })], imageSizes: new Map([['1.png', PHONE]]) } },
  ])('names the next step between the picture and the bars: $name', ({ changes }) => {
    const { scenes, bars, width } = film(changes)
    const { plate } = scenes[0]!.action!

    expect(plate.y).toBeGreaterThanOrEqual(Math.max(...scenes[0]!.pictures.map(({ box }) => box.y + box.height)) + 6)
    expect(plate.y + plate.height).toBeLessThanOrEqual(bars[0]!.y - 6)
    expect(plate.x).toBeGreaterThanOrEqual(0)
    expect(plate.x + plate.width).toBeLessThanOrEqual(width)
  })

  it.each([1, 6, 20, 60])('keeps a bar for each of %i screens inside the film', (count) => {
    const { bars, width } = film({ panels: Array.from({ length: count }, (_, index) => panel(index + 1)) })

    expect(bars).toHaveLength(count)
    expect(bars.every((bar) => bar.width > 0 && bar.x >= 0 && bar.x + bar.width <= width)).toBe(true)
  })

  it('has no length without screens', () => {
    expect(film({ panels: [] })).toMatchObject({ scenes: [], bars: [], seconds: 0 })
  })
})

describe('chooseFilmShape', () => {
  const sizes = (...list: Size[]) => new Map(list.map((size, index) => [String(index), size]))

  it.each([
    { name: 'desktop screens', images: sizes(DESKTOP, DESKTOP), isWide: true },
    { name: 'phone screens', images: sizes(PHONE, PHONE), isWide: false },
    { name: 'both', images: sizes(DESKTOP, PHONE, PHONE), isWide: true },
    { name: 'a long phone page', images: sizes({ width: 390, height: 6000 }), isWide: false },
  ])('fits $name', ({ images, isWide }) => {
    const { width, stageHeight } = chooseFilmShape(images, 1.6)

    expect(width > stageHeight).toBe(isWide)
    expect(stageHeight).toBeLessThanOrEqual(820)
  })
})

describe('enlarge', () => {
  const box: Rect = { x: 0, y: 0, width: 944, height: 590 }
  const enlargedBy = (image: Size, rect: Rect, isChosen = false) => {
    const whole = { x: 0, y: 0, width: 944, height: (944 / image.width) * image.height }
    return { placed: enlarge(image, whole, { rect, isChosen }, box), whole }
  }

  it('keeps small screenshots from getting blurry', () => {
    const { placed } = enlargedBy(DESKTOP, { x: 0.45, y: 0.45, width: 0.05, height: 0.05 })

    expect(placed.width / DESKTOP.width).toBeLessThanOrEqual(1.5)
  })

  it('goes further into a sharp screenshot only when the area was chosen by hand', () => {
    const sharp = { width: 5760, height: 3600 }
    const small = { x: 0.45, y: 0.45, width: 0.05, height: 0.05 }

    expect(enlargedBy(sharp, small).placed.width).toBeCloseTo(944 * 2.5)
    expect(enlargedBy(sharp, small, true).placed.width).toBeCloseTo(5760 * 1.5)
  })

  it.each([
    { name: 'top left', rect: { x: 0, y: 0, width: 0.3, height: 0.3 } },
    { name: 'bottom right', rect: { x: 0.7, y: 0.7, width: 0.3, height: 0.3 } },
  ])('never shows past the edge of the screen: $name', ({ rect }) => {
    const { placed } = enlargedBy(DESKTOP, rect)

    expect(placed.x).toBeLessThanOrEqual(0)
    expect(placed.y).toBeLessThanOrEqual(0)
    expect(placed.x + placed.width).toBeGreaterThanOrEqual(box.width - 0.001)
    expect(placed.y + placed.height).toBeGreaterThanOrEqual(box.height - 0.001)
  })
})

describe('chooseAreas', () => {
  it('prefers the area chosen by hand, for that scene only', () => {
    const twice = [panel(1), panel(2, { frames: panel(1).frames })]
    const chosen = new Map([[sceneKey(twice[1]!, 1), { x: 0, y: 0, width: 0.2, height: 0.2 }]])

    expect(chooseAreas(twice, { found: new Map([['1.png', CENTER]]), chosen })).toEqual([
      { rect: CENTER, isChosen: false },
      { rect: { x: 0, y: 0, width: 0.2, height: 0.2 }, isChosen: true },
    ])
  })
})
