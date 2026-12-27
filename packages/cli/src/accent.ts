import { UsageError } from './io.js'

type Rgb = readonly [number, number, number]

export interface AccentColors {
  text: string
  line: string
  tint: string
  tintText: string
}

export interface Accent {
  color: string
  light: AccentColors
  dark: AccentColors
}

const TEXT_CONTRAST = 4.5
const LINE_CONTRAST = 3
const TINT_SHARE = 0.12
const MIX_STEP = 0.05
const WHITE = '#ffffff'
const BLACK = '#000000'
const LIGHT_SURFACES = { background: '#f6f7f9', card: '#ffffff', readableToward: BLACK }
const DARK_SURFACES = { background: '#12141b', card: '#12141b', readableToward: WHITE }

function toRgb(hex: string): Rgb {
  const value = Number.parseInt(hex.slice(1), 16)
  return [value >> 16, (value >> 8) & 255, value & 255]
}

function mix(from: string, to: string, share: number): string {
  const target = toRgb(to)
  const channels = toRgb(from).map((channel, index) => Math.round(channel + (target[index]! - channel) * share))
  return `#${channels.map((channel) => channel.toString(16).padStart(2, '0')).join('')}`
}

function luminance(hex: string): number {
  const [red, green, blue] = toRgb(hex).map((channel) => {
    const value = channel / 255
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  }) as unknown as Rgb
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue
}

export function contrast(a: string, b: string): number {
  const [darker, lighter] = [luminance(a), luminance(b)].sort((x, y) => x - y) as [number, number]
  return (lighter + 0.05) / (darker + 0.05)
}

function untilContrast(color: string, against: string, toward: string, minimum: number): string {
  let readable = color
  for (let share = MIX_STEP; contrast(readable, against) < minimum && share <= 1; share += MIX_STEP) {
    readable = mix(color, toward, share)
  }
  return readable
}

function accentOn(color: string, { background, card, readableToward }: typeof LIGHT_SURFACES): AccentColors {
  const tint = mix(card, color, TINT_SHARE)
  return {
    text: contrast(color, WHITE) >= TEXT_CONTRAST ? WHITE : BLACK,
    line: untilContrast(color, background, readableToward, LINE_CONTRAST),
    tint,
    tintText: untilContrast(color, tint, readableToward, TEXT_CONTRAST),
  }
}

export function parseAccent(value: string): Accent {
  const digits = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value)?.[1]?.toLowerCase()
  if (!digits) throw new UsageError(`--accent must be a hex color such as "#0f766e" (got "${value}")`)
  const color = `#${digits.length === 3 ? [...digits].map((digit) => digit + digit).join('') : digits}`
  return { color, light: accentOn(color, LIGHT_SURFACES), dark: accentOn(color, DARK_SURFACES) }
}

function declare(color: string, { text, line, tint, tintText }: AccentColors): string {
  return Object.entries({
    '--primary': color,
    '--primary-foreground': text,
    '--ring': line,
    '--fm-line': line,
    '--fm-current': line,
    '--fm-glow': line,
    '--accent': tint,
    '--accent-foreground': tintText,
  })
    .map(([name, colorValue]) => `${name}: ${colorValue}`)
    .join('; ')
}

export function accentCss({ color, light, dark }: Accent): string {
  return `:root { ${declare(color, light)} }\n      .dark { ${declare(color, dark)} }`
}
