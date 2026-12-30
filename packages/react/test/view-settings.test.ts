import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  DEFAULT_VIEW_SETTINGS,
  formatViewSettings,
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

  it.each([null, '', '{', 'null', '[]', '7', '"list"', '{"imagePercent":"150"}', '{"imagePercent":90}', '{"imagePercent":900}', '{"openingView":"grid","areCodesShown":0}'])(
    'open as usual when %s is saved',
    (text) => {
      expect(parseViewSettings(text)).toEqual(DEFAULT_VIEW_SETTINGS)
    },
  )

  it('keep the good values next to a broken one', () => {
    expect(parseViewSettings('{"imagePercent":-3,"imageFit":"fill","later":1}')).toEqual({ ...DEFAULT_VIEW_SETTINGS, imageFit: 'fill' })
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
