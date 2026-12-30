export type ImageFit = 'auto' | 'fill'
export type OpeningViewSetting = 'canvas' | 'list'

export interface ViewSettings {
  imagePercent: number
  imageFit: ImageFit
  areCodesShown: boolean
  areWhoAndRouteShown: boolean
  areLineNamesShown: boolean
  openingView: OpeningViewSetting
  isMotionReduced: boolean
}

export const IMAGE_PERCENT = { smallest: 100, largest: 200, step: 5 } as const

export const DEFAULT_VIEW_SETTINGS: ViewSettings = {
  imagePercent: IMAGE_PERCENT.smallest,
  imageFit: 'auto',
  areCodesShown: true,
  areWhoAndRouteShown: true,
  areLineNamesShown: true,
  openingView: 'canvas',
  isMotionReduced: false,
}

export const READER_SETTINGS = ['imagePercent', 'imageFit', 'areLineNamesShown', 'isMotionReduced'] as const satisfies ReadonlyArray<keyof ViewSettings>

const isOnOff = (value: unknown) => typeof value === 'boolean'

const IS_VALID: Record<keyof ViewSettings, (value: unknown) => boolean> = {
  imagePercent: (value) => typeof value === 'number' && value >= IMAGE_PERCENT.smallest && value <= IMAGE_PERCENT.largest,
  imageFit: (value) => value === 'auto' || value === 'fill',
  areCodesShown: isOnOff,
  areWhoAndRouteShown: isOnOff,
  areLineNamesShown: isOnOff,
  openingView: (value) => value === 'canvas' || value === 'list',
  isMotionReduced: isOnOff,
}

const SETTING_NAMES = Object.keys(DEFAULT_VIEW_SETTINGS) as Array<keyof ViewSettings>

function readObject(text: string | null): Partial<Record<string, unknown>> {
  try {
    const value: unknown = JSON.parse(text ?? '{}')
    return typeof value === 'object' && value !== null ? { ...value } : {}
  } catch {
    return {}
  }
}

export function parseViewSettings(text: string | null): ViewSettings {
  const saved = readObject(text)
  const valid = SETTING_NAMES.filter((name) => IS_VALID[name](saved[name])).map((name) => [name, saved[name]])
  return { ...DEFAULT_VIEW_SETTINGS, ...Object.fromEntries(valid) }
}

export function formatViewSettings(settings: ViewSettings): string | null {
  const changed = SETTING_NAMES.filter((name) => settings[name] !== DEFAULT_VIEW_SETTINGS[name])
  return changed.length > 0 ? JSON.stringify(Object.fromEntries(changed.map((name) => [name, settings[name]]))) : null
}

export function withDefaults(settings: ViewSettings, names: ReadonlyArray<keyof ViewSettings>): ViewSettings {
  return { ...settings, ...Object.fromEntries(names.map((name) => [name, DEFAULT_VIEW_SETTINGS[name]])) }
}

export function readerViewSettings(settings: ViewSettings): ViewSettings {
  return { ...DEFAULT_VIEW_SETTINGS, ...Object.fromEntries(READER_SETTINGS.map((name) => [name, settings[name]])) }
}
