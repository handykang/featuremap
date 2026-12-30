import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  DEFAULT_VIEW_SETTINGS,
  formatViewSettings,
  IMAGE_PERCENT_STOPS,
  nearestImageStop,
  parseViewSettings,
  READER_SETTINGS,
  readerViewSettings,
  withDefaults,
  type ViewSettings,
} from '../src/model/view-settings'

const OTHERS: ViewSettings = {
  imagePercent: 150,
  imageFit: 'fill',
  areCodesShown: false,
  areWhoAndRouteShown: false,
  areLineNamesShown: false,
  openingView: 'list',
  isMotionReduced: true,
}

describe('view settings in the browser', () => {
  it('come back as they were written', () => {
    expect(parseViewSettings(formatViewSettings(OTHERS))).toEqual(OTHERS)
  })

  it('leave nothing behind when every value is the usual one', () => {
    expect(formatViewSettings(DEFAULT_VIEW_SETTINGS)).toBeNull()
  })

  it.each([null, '', '{', 'null', '[]', '7', '"list"', '{"imagePercent":"150"}', '{"imagePercent":49}', '{"imagePercent":401}', '{"imagePercent":1e999}', '{"imagePercent":null}', '{"openingView":"grid","areCodesShown":0}'])(
    'open as usual when %s is saved',
    (text) => {
      expect(parseViewSettings(text)).toEqual(DEFAULT_VIEW_SETTINGS)
    },
  )

  it.each([50, 100, 105, 185, 200, 400])('keep a size of %d%%, also one the slider has no stop for', (imagePercent) => {
    expect(parseViewSettings(JSON.stringify({ imagePercent })).imagePercent).toBe(imagePercent)
  })

  it('keep the good values next to a broken one', () => {
    expect(parseViewSettings('{"imagePercent":-3,"imageFit":"fill","later":1}')).toEqual({ ...DEFAULT_VIEW_SETTINGS, imageFit: 'fill' })
  })
})

describe('the stops of the size slider', () => {
  it('put 50, 100, 200 and 400 at the same distance', () => {
    expect([50, 100, 200, 400].map(nearestImageStop)).toEqual([0, 10, 20, 30])
  })

  it('are finer for small images and always round numbers', () => {
    expect(IMAGE_PERCENT_STOPS.slice(0, 3)).toEqual([50, 55, 60])
    expect(IMAGE_PERCENT_STOPS.slice(10, 13)).toEqual([100, 110, 120])
    expect(IMAGE_PERCENT_STOPS.slice(-3)).toEqual([360, 380, 400])
  })

  it('show a size saved between two stops at the nearest one', () => {
    expect(IMAGE_PERCENT_STOPS[nearestImageStop(185)]).toBe(180)
  })
})

describe('view settings of a reader', () => {
  it('never hide or show what only the team sees', () => {
    expect(readerViewSettings(OTHERS)).toEqual({ ...OTHERS, areCodesShown: true, areWhoAndRouteShown: true, openingView: 'canvas' })
  })

  it('reset without touching the choices of the team', () => {
    expect(withDefaults(OTHERS, READER_SETTINGS)).toEqual({ ...DEFAULT_VIEW_SETTINGS, areCodesShown: false, areWhoAndRouteShown: false, openingView: 'list' })
  })
})

it('every animation asks the viewer, not only the device, whether to move', () => {
  const root = path.resolve(import.meta.dirname, '../src')
  const askingMotion = readdirSync(root, { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.tsx?$/.test(file))
    .filter((file) => /import \{[^}]*useReducedMotion[^}]*\} from ['"]motion\/react/.test(readFileSync(path.join(root, file), 'utf8')))

  expect(askingMotion).toEqual([])
})
