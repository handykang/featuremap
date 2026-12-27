import { stat } from 'node:fs/promises'
import path from 'node:path'
import { parseAccent, type Accent } from './accent.js'
import type { ReaderButton, ReaderPayload, ReaderTheme } from './bundle.js'
import { UsageError, type CliIo } from './io.js'

export const READER_FLAGS = {
  reader: { type: 'boolean', default: false },
  theme: { type: 'string' },
  home: { type: 'string' },
  logo: { type: 'string' },
  button: { type: 'string' },
  accent: { type: 'string' },
} as const

export interface ReaderFlagValues {
  reader: boolean
  theme?: string
  home?: string
  logo?: string
  button?: string
  accent?: string
}

export interface ReaderOptions {
  theme: ReaderTheme
  home?: string
  logoFile?: string
  button?: ReaderButton
  accent?: Accent
}

const THEMES: readonly ReaderTheme[] = ['light', 'dark', 'system']
const LOGO_TYPES = new Set(['.svg', '.png', '.webp', '.jpg', '.jpeg', '.avif', '.gif'])
const SAFE_LINK = /^(?:https?:\/\/|(?![a-z][a-z0-9+.-]*:))[^\s\p{Cc}]+$/iu

function parseTheme(value: string): ReaderTheme {
  const theme = THEMES.find((candidate) => candidate === value)
  if (!theme) throw new UsageError(`--theme must be "light", "dark" or "system" (got "${value}")`)
  return theme
}

function parseButton(value: string): ReaderButton {
  const [, label = '', href = ''] = /^([^=]*)=(.*)$/s.exec(value) ?? []
  if (label.trim() === '' || !SAFE_LINK.test(href)) {
    throw new UsageError(`--button must be "<text>=<path or http(s) URL>" (got "${value}")`)
  }
  return { label: label.trim(), href }
}

async function resolveLogo(logo: string, cwd: string): Promise<string> {
  const file = path.resolve(cwd, logo)
  if (!LOGO_TYPES.has(path.extname(file).toLowerCase())) throw new UsageError(`--logo must be an image file (got "${logo}")`)
  const isFile = await stat(file).then((info) => info.isFile(), () => false)
  if (!isFile) throw new UsageError(`--logo does not exist: ${file}`)
  return file
}

export async function parseReaderOptions(values: ReaderFlagValues, io: CliIo): Promise<ReaderOptions | undefined> {
  const { reader, theme = 'system', home, logo, button, accent } = values
  if (!reader) {
    const unused = (['theme', 'home', 'logo', 'button', 'accent'] as const).find((name) => values[name] !== undefined)
    if (unused) throw new UsageError(`--${unused} works only with --reader`)
    return undefined
  }
  if (home !== undefined && !SAFE_LINK.test(home)) {
    throw new UsageError(`--home must be a path or an http(s) URL (got "${home}")`)
  }
  return {
    theme: parseTheme(theme),
    ...(home !== undefined ? { home } : {}),
    ...(logo !== undefined ? { logoFile: await resolveLogo(logo, io.cwd) } : {}),
    ...(button !== undefined ? { button: parseButton(button) } : {}),
    ...(accent !== undefined ? { accent: parseAccent(accent) } : {}),
  }
}

export function logoName(logoFile: string): string {
  return `logo${path.extname(logoFile).toLowerCase()}`
}

export function toReaderPayload({ theme, home, logoFile, button }: ReaderOptions, logoBase: string): ReaderPayload {
  return {
    theme,
    ...(home !== undefined ? { home } : {}),
    ...(logoFile !== undefined ? { logo: `${logoBase}${logoName(logoFile)}` } : {}),
    ...(button !== undefined ? { button } : {}),
  }
}
