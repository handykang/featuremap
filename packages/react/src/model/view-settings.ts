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

const IMAGE_PERCENT = { smallest: 50, usual: 100, largest: 400 } as const
export const IMAGE_PERCENT_MARKS = [50, 100, 200, 400] as const
const STOPS_BETWEEN_MARKS = 10

export const IMAGE_PERCENT_STOPS: readonly number[] = [
  ...IMAGE_PERCENT_MARKS.slice(0, -1).flatMap((mark) => Array.from({ length: STOPS_BETWEEN_MARKS }, (_, stop) => mark + (mark * stop) / STOPS_BETWEEN_MARKS)),
  IMAGE_PERCENT.largest,
]
export const USUAL_IMAGE_STOP = IMAGE_PERCENT_STOPS.indexOf(IMAGE_PERCENT.usual)

export function nearestImageStop(percent: number): number {
  const distances = IMAGE_PERCENT_STOPS.map((stop) => Math.abs(stop - percent))
  return distances.indexOf(Math.min(...distances))
}

export const DEFAULT_VIEW_SETTINGS: ViewSettings = {
  imagePercent: IMAGE_PERCENT.usual,
  imageFit: 'auto',
  areCodesShown: true,
  areWhoAndRouteShown: true,
  areLineNamesShown: true,
  openingView: 'canvas',
  isMotionReduced: false,
}

export function isImageShrunk({ imagePercent }: ViewSettings): boolean {
  return imagePercent < IMAGE_PERCENT.usual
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
