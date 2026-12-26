import { stat } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import type { Column, Meta } from '@featuremap/schema'
import type { BrowserContext, LaunchOptions, Page } from 'playwright'
import { z } from 'zod'
import { UsageError } from '../io.js'

export const CAPTURE_CONFIG_FILE = 'featuremap.capture.mjs'

export interface CaptureStepContext {
  page: Page
  context: BrowserContext
  baseUrl: string
  cardId: string
  column: string
}

export type CaptureStep = (step: CaptureStepContext) => unknown

export interface CaptureSettings {
  viewport?: { width: number; height: number }
  deviceScaleFactor?: number
  isMobile?: boolean
  locale?: string
  timezone?: string
  theme?: 'light' | 'dark'
  now?: string
  waitFor?: string
  mask?: string[]
  hide?: string[]
  allowRedirect?: boolean
  beforeOpen?: CaptureStep
  afterOpen?: CaptureStep
}

export interface ColumnCaptureSettings extends CaptureSettings {
  baseUrl?: string
}

export interface CardCaptureSettings extends CaptureSettings {
  path?: string
  skip?: string
}

export interface CaptureConfig extends CaptureSettings {
  baseUrl?: string
  launchOptions?: LaunchOptions
  columns?: Record<string, ColumnCaptureSettings>
  cards?: Record<string, CardCaptureSettings>
}

export interface ResolvedSettings {
  viewport: { width: number; height: number }
  deviceScaleFactor: number
  isMobile: boolean
  locale: string
  timezone: string
  theme: 'light' | 'dark'
  now: string
  waitFor: string | undefined
  mask: string[]
  hide: string[]
  allowRedirect: boolean
  beforeOpen: CaptureStep[]
  afterOpen: CaptureStep[]
}

const StepSchema = z.custom<CaptureStep>((value) => typeof value === 'function', 'must be a function')
const HttpUrlSchema = z.url({ protocol: /^https?$/, error: 'must be an http(s) URL' })

const SettingsSchema = z
  .object({
    viewport: z.object({ width: z.number().int().positive(), height: z.number().int().positive() }).strict(),
    deviceScaleFactor: z.number().positive().max(4),
    isMobile: z.boolean(),
    locale: z.string().min(1),
    timezone: z.string().min(1),
    theme: z.enum(['light', 'dark']),
    now: z.iso.datetime({ offset: true, error: 'must be an ISO date-time such as 2026-01-01T12:00:00+09:00' }),
    waitFor: z.string().min(1),
    mask: z.array(z.string().min(1)),
    hide: z.array(z.string().min(1)),
    allowRedirect: z.boolean(),
    beforeOpen: StepSchema,
    afterOpen: StepSchema,
  })
  .partial()

const CaptureConfigSchema = SettingsSchema.extend({
  baseUrl: HttpUrlSchema.optional(),
  launchOptions: z.custom<LaunchOptions>((value) => typeof value === 'object' && value !== null).optional(),
  columns: z.record(z.string(), SettingsSchema.extend({ baseUrl: HttpUrlSchema.optional() }).strict()).optional(),
  cards: z
    .record(z.string(), SettingsSchema.extend({ path: z.string().min(1), skip: z.string().min(1) }).partial().strict())
    .optional(),
}).strict()

const DESKTOP = { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, isMobile: false }
const TABLET = { viewport: { width: 820, height: 1180 }, deviceScaleFactor: 2, isMobile: true }
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true }
const DEVICE_BY_FRAME = { desktop: DESKTOP, tablet: TABLET, mobile: PHONE, phone: PHONE } as const
const REGION_BY_LANG = {
  ko: { locale: 'ko-KR', timezone: 'Asia/Seoul' },
  en: { locale: 'en-US', timezone: 'UTC' },
} as const
const DEFAULT_NOW = '2026-01-01T03:00:00Z'

export function parseCaptureConfig(raw: unknown, displayName: string): CaptureConfig {
  const parsed = CaptureConfigSchema.safeParse(raw)
  if (parsed.success) return parsed.data
  const issues = parsed.error.issues.map((issue) => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`)
  throw new UsageError(`${displayName} is not a valid capture config\n${issues.join('\n')}`)
}

export async function loadCaptureConfig(root: string, explicitFile: string | undefined): Promise<CaptureConfig> {
  const file = explicitFile ?? path.join(root, CAPTURE_CONFIG_FILE)
  const exists = await stat(file).then((info) => info.isFile(), () => false)
  if (!exists) {
    if (explicitFile) throw new UsageError(`featuremap capture: config not found: ${explicitFile}`)
    return {}
  }
  const module = (await import(pathToFileURL(file).href)) as { default?: unknown }
  return parseCaptureConfig(module.default, path.basename(file))
}

export function ownValue<T>(record: Record<string, T> | undefined, key: string): T | undefined {
  return record && Object.hasOwn(record, key) ? record[key] : undefined
}

export function resolveSettings(config: CaptureConfig, meta: Meta, column: Column, cardId: string): ResolvedSettings {
  const layers = [config, ownValue(config.columns, column.key) ?? {}, ownValue(config.cards, cardId) ?? {}]
  const pick = <K extends keyof CaptureSettings>(key: K) =>
    layers.reduce<CaptureSettings[K] | undefined>((value, layer) => layer[key] ?? value, undefined)
  const steps = (key: 'beforeOpen' | 'afterOpen') => layers.flatMap((layer) => layer[key] ?? [])
  const device = DEVICE_BY_FRAME[column.frame ?? meta.frame]
  const region = REGION_BY_LANG[meta.lang]
  return {
    viewport: pick('viewport') ?? device.viewport,
    deviceScaleFactor: pick('deviceScaleFactor') ?? device.deviceScaleFactor,
    isMobile: pick('isMobile') ?? device.isMobile,
    locale: pick('locale') ?? region.locale,
    timezone: pick('timezone') ?? region.timezone,
    theme: pick('theme') ?? 'light',
    now: pick('now') ?? DEFAULT_NOW,
    waitFor: pick('waitFor'),
    mask: layers.flatMap((layer) => layer.mask ?? []),
    hide: layers.flatMap((layer) => layer.hide ?? []),
    allowRedirect: pick('allowRedirect') ?? false,
    beforeOpen: steps('beforeOpen'),
    afterOpen: steps('afterOpen'),
  }
}
