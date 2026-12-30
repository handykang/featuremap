import { describe, expect, it } from 'vitest'
import { findContentArea, joinAreas, type Pixels } from '../src/model/content-area'
import type { Rect } from '../src/model/minimap'

type Color = readonly [number, number, number]

const BLACK: Color = [17, 17, 17]
const WHITE: Color = [255, 255, 255]
const WIDE = { width: 720, height: 450 }
const DIALOG: Rect = { x: 270, y: 160, width: 180, height: 130 }

class Screen {
  readonly pixels: Pixels

  constructor({ width, height }: { width: number; height: number }, color: Color) {
    this.pixels = { width, height, data: new Uint8ClampedArray(width * height * 4).fill(255) }
    this.box({ x: 0, y: 0, width, height }, color)
  }

  box({ x, y, width, height }: Rect, [r, g, b]: Color): this {
    for (let row = y; row < y + height; row += 1) {
      for (let column = x; column < x + width; column += 1) this.pixels.data.set([r, g, b], (row * this.pixels.width + column) * 4)
    }
    return this
  }

  lines({ x, y, width, height }: Rect, color: Color): this {
    for (let row = y; row < y + height; row += 14) {
      for (let column = x; column < x + width; column += 6) this.box({ x: column, y: row, width: Math.min(3, x + width - column), height: 7 }, color)
    }
    return this
  }

  behindScrim(strength: number): this {
    const { data } = this.pixels
    for (let at = 0; at < data.length; at += 1) if (at % 4 < 3) data[at] = data[at]! * (1 - strength)
    return this
  }

  find() {
    return findContentArea(this.pixels)
  }
}

const inside = (area: Rect | null, size: { width: number; height: number }) =>
  area && {
    x: Math.round(area.x * size.width),
    y: Math.round(area.y * size.height),
    width: Math.round(area.width * size.width),
    height: Math.round(area.height * size.height),
  }
const padded = ({ x, y, width, height }: Rect, padding = 22): Rect => ({ x: x - padding, y: y - padding, width: width + padding * 2, height: height + padding * 2 })

const pageBehind = (background: Color, text: Color) => new Screen(WIDE, background).lines({ x: 30, y: 30, width: 660, height: 390 }, text)
const withDialog = (screen: Screen, panel: Color, text: Color) =>
  screen.box(DIALOG, panel).lines({ x: 300, y: 180, width: 120, height: 40 }, text).box({ x: 290, y: 245, width: 140, height: 26 }, [79, 70, 229])

describe('findContentArea', () => {
  it.each([
    { name: 'a white dialog over a white page', screen: withDialog(pageBehind(WHITE, BLACK).behindScrim(0.6), WHITE, BLACK) },
    { name: 'a white dialog over a lightly dimmed page', screen: withDialog(pageBehind(WHITE, BLACK).behindScrim(0.3), WHITE, BLACK) },
    { name: 'a dark dialog over a dark page', screen: withDialog(pageBehind([11, 11, 14], [228, 228, 231]).behindScrim(0.6), [28, 28, 32], [228, 228, 231]) },
  ])('finds $name', ({ screen }) => {
    expect(inside(screen.find(), WIDE)).toEqual(padded(DIALOG))
  })

  const FORM: Rect = { x: 250, y: 120, width: 201, height: 119 }
  const form = (background: Color = WHITE, ink: Color = BLACK) => new Screen(WIDE, background).lines(FORM, ink)

  it.each([
    { name: 'on an empty light page', screen: form() },
    { name: 'on an empty dark page', screen: form([11, 11, 14], [228, 228, 231]) },
    { name: 'over faint text in the background', screen: new Screen(WIDE, WHITE).lines({ x: 20, y: 20, width: 680, height: 400 }, [236, 236, 239]).box(FORM, WHITE).lines(FORM, BLACK) },
    { name: 'over larger grey text in the background', screen: new Screen(WIDE, WHITE).lines({ x: 20, y: 20, width: 680, height: 400 }, [200, 200, 205]).box(padded(FORM, 8), WHITE).lines(FORM, BLACK) },
    { name: 'without a small badge in the corner', screen: form().box({ x: 640, y: 415, width: 60, height: 20 }, BLACK) },
  ])('finds the content $name', ({ screen }) => {
    expect(inside(screen.find(), WIDE)).toEqual(padded(FORM))
  })

  const PALE_BLUE: Color = [191, 219, 254]
  const shopWindow = () => {
    const screen = new Screen(WIDE, [248, 250, 252]).box({ x: 22, y: 14, width: 80, height: 14 }, [15, 118, 110])
    for (const [column, color] of ([[153, 246, 228], [253, 230, 138], [254, 202, 202], PALE_BLUE] as const).entries()) {
      for (const y of [72, 261]) screen.box({ x: 31 + column * 171, y, width: 140, height: 101 }, color)
    }
    return screen
  }

  it('keeps a pale button that belongs to the content', () => {
    const button = { x: 250, y: 260, width: 201, height: 20 }
    expect(inside(form().box(button, PALE_BLUE).find(), WIDE)).toEqual(padded({ ...FORM, height: 160 }))
  })

  const photo = () => {
    const screen = new Screen(WIDE, WHITE)
    for (let y = 0; y < WIDE.height; y += 2) {
      for (let x = 0; x < WIDE.width; x += 2) screen.box({ x, y, width: 2, height: 2 }, [90 + (y >> 2) + ((x * 7 + y * 13) % 23), 140 + (x >> 4), 230 - (y >> 1)])
    }
    return screen
  }
  const TALL = { width: 88, height: 720 }

  it.each([
    { name: 'a photo that fills the screen', screen: photo() },
    { name: 'a page that is full of text', screen: pageBehind(WHITE, BLACK) },
    { name: 'pale pictures from side to side', screen: shopWindow() },
    { name: 'a long page', screen: new Screen(TALL, WHITE).lines({ x: 4, y: 4, width: 80, height: 700 }, BLACK) },
    { name: 'an empty page', screen: new Screen(WIDE, WHITE) },
    { name: 'one pixel', screen: new Screen({ width: 1, height: 1 }, WHITE) },
  ])('shows the whole screen for $name', ({ screen }) => {
    expect(screen.find()).toBeNull()
  })
})

describe('joinAreas', () => {
  const left: Rect = { x: 0.25, y: 0.25, width: 0.25, height: 0.25 }
  const right: Rect = { x: 0.5, y: 0.5, width: 0.25, height: 0.25 }

  it.each([
    { name: 'covers both screens', areas: [left, right], joined: { x: 0.25, y: 0.25, width: 0.5, height: 0.5 } },
    { name: 'gives up when one screen has no area', areas: [left, null], joined: null },
    { name: 'gives up without screens', areas: [], joined: null },
  ])('$name', ({ areas, joined }) => {
    expect(joinAreas(areas)).toEqual(joined)
  })
})
