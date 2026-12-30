import { stat } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { LangSchema, ShotSchema, type Column, type Language, type Meta } from '@featuremap/schema'
import type { BrowserContext, LaunchOptions, Locator, Page } from 'playwright'
import { z } from 'zod'
import { UsageError } from '../io.js'
import { IMAGE_FORMATS, type ImageFormat } from './image-format.js'

export const CAPTURE_CONFIG_FILE = 'featuremap.capture.mjs'

export interface CaptureStepContext {
  page: Page
  context: BrowserContext
  baseUrl: string
  cardId: string
  column: string
  language: Language
}

export type CaptureStep = (step: CaptureStepContext) => unknown

export interface CaptureSettings {
  viewport?: { width: number; height: number }
  deviceScaleFactor?: number
  isMobile?: boolean
  locale?: string
  timezone?: string
  theme?: 'light' | 'dark'
  userAgent?: string
  now?: string
  waitFor?: string
  mask?: string[]
  hide?: string[]
  maxDiffPixels?: number
  imageFormat?: ImageFormat
  allowRedirect?: boolean
  stepTimeout?: number
  reducedMotion?: 'reduce' | 'no-preference'
  beforeOpen?: CaptureStep
  afterOpen?: CaptureStep
}

export interface ColumnCaptureSettings extends CaptureSettings {
  baseUrl?: string
  environment?: string
}

export interface CardAddress extends CaptureSettings {
  path?: string
  skip?: string
}

export interface CardCaptureSettings extends CardAddress {
  languages?: Partial<Record<Language, CardAddress>>
}

export type LocalizePath = (path: string, card: { cardId: string; column: string }) => string

export interface LanguageCaptureSettings extends CaptureSettings {
  baseUrl?: string
  path?: LocalizePath
}

export type ReplayTarget = (page: Page) => Locator

export type ReplayFiles = string[] | Array<{ name: string; mimeType: string; buffer: Buffer }>

export type ReplayStepPlan = {
  card: string
  title: string
  after?: (page: Page) => unknown
} & (
  | { click: ReplayTarget }
  | { type: ReplayTarget; value: string; append?: boolean }
  | { chooseFiles: ReplayTarget; files: ReplayFiles | ((page: Page) => ReplayFiles | Promise<ReplayFiles>) }
)

export interface ReplayPlan extends CaptureSettings {
  title: string
  path?: string
  column?: string
  steps: ReplayStepPlan[]
}

export interface SharedFiles {
  files: string[]
  flows?: string[]
}

export interface AffectedSettings {
  ignore?: string[]
  shared?: SharedFiles[]
}

export interface CoverageSettings {
  screens: string[]
  ignore?: string[]
}

export interface CaptureConfig extends CaptureSettings {
  baseUrl?: string
  environment?: string
  build?: string
  concurrency?: number
  launchOptions?: LaunchOptions
  columns?: Record<string, ColumnCaptureSettings>
  cards?: Record<string, CardCaptureSettings>
  languages?: Partial<Record<Language, LanguageCaptureSettings>>
  replays?: Record<string, ReplayPlan>
  affected?: AffectedSettings
  coverage?: CoverageSettings
}

export interface ResolvedSettings {
  viewport: { width: number; height: number }
  deviceScaleFactor: number
  isMobile: boolean
  locale: string
  timezone: string
  theme: 'light' | 'dark'
  userAgent: string | undefined
  now: string
  waitFor: string | undefined
  mask: string[]
  hide: string[]
  maxDiffPixels: number
  imageFormat: ImageFormat
  allowRedirect: boolean
  stepTimeout: number | undefined
  reducedMotion: 'reduce' | 'no-preference' | undefined
  beforeOpen: CaptureStep[]
  afterOpen: CaptureStep[]
}

const StepSchema = z.custom<CaptureStep>((value) => typeof value === 'function', 'must be a function')
const HttpUrlSchema = z.url({ protocol: /^https?$/, error: 'must be an http(s) URL' })

const LONGEST_TIMER_MS = 2 ** 31 - 1

const SettingsSchema = z
  .object({
    viewport: z.object({ width: z.number().int().positive(), height: z.number().int().positive() }).strict(),
    deviceScaleFactor: z.number().positive().max(4),
    isMobile: z.boolean(),
    locale: z.string().min(1),
    timezone: z.string().min(1),
    theme: z.enum(['light', 'dark']),
    userAgent: z.string().regex(/^[\t\x20-\x7e]+$/, 'must be one line of plain letters, digits and signs'),
    now: z.iso.datetime({ offset: true, error: 'must be an ISO date-time such as 2026-01-01T12:00:00+09:00' }),
    waitFor: z.string().min(1),
    mask: z.array(z.string().min(1)),
    hide: z.array(z.string().min(1)),
    maxDiffPixels: z.number().int().nonnegative(),
    imageFormat: z.enum(IMAGE_FORMATS),
    allowRedirect: z.boolean(),
    stepTimeout: z.number().int().positive().max(LONGEST_TIMER_MS),
    reducedMotion: z.enum(['reduce', 'no-preference']),
    beforeOpen: StepSchema,
    afterOpen: StepSchema,
  })
  .partial()

const TargetSchema = z.custom<ReplayTarget>((value) => typeof value === 'function', 'must be a function')
const stepBase = {
  card: z.string().min(1),
  title: z.string().min(1),
  after: z.custom<(page: Page) => unknown>((value) => typeof value === 'function', 'must be a function').optional(),
}
const FilesSchema = z.custom<Extract<ReplayStepPlan, { files: unknown }>['files']>(
  (value) => typeof value === 'function' || (Array.isArray(value) && value.length > 0),
  'must be a list of files or a function that returns one',
)
const ReplayStepPlanSchema = z.union(
  [
    z.object({ ...stepBase, click: TargetSchema }).strict(),
    z.object({ ...stepBase, type: TargetSchema, value: z.string().min(1), append: z.boolean().optional() }).strict(),
    z.object({ ...stepBase, chooseFiles: TargetSchema, files: FilesSchema }).strict(),
  ],
  { error: 'must have card, title and one of: click · type with value · chooseFiles with files' },
)
const ReplayPlanSchema = SettingsSchema.extend({
  title: z.string().min(1),
  path: z.string().min(1).optional(),
  column: z.string().min(1).optional(),
  steps: z.array(ReplayStepPlanSchema).min(1),
}).strict()

const NamesSchema = z.array(z.string().min(1)).min(1)
const AffectedSettingsSchema = z
  .object({
    ignore: z.array(z.string().min(1)).optional(),
    shared: z.array(z.object({ files: NamesSchema, flows: NamesSchema.optional() }).strict()).optional(),
  })
  .strict()

const CoverageSettingsSchema = z.object({ screens: NamesSchema, ignore: z.array(z.string().min(1)).optional() }).strict()

const CardAddressSchema = SettingsSchema.extend({ path: z.string().min(1), skip: z.string().min(1) }).partial().strict()
const LanguageSettingsSchema = SettingsSchema.extend({
  baseUrl: HttpUrlSchema.optional(),
  path: z.custom<LocalizePath>((value) => typeof value === 'function', 'must be a function such as (path) => `/en${path}`').optional(),
}).strict()

const { environment: EnvironmentSchema, build: BuildSchema } = ShotSchema.shape

const CaptureConfigSchema = SettingsSchema.extend({
  baseUrl: HttpUrlSchema.optional(),
  environment: EnvironmentSchema,
  build: BuildSchema,
  concurrency: z.number().int().positive().optional(),
  launchOptions: z.custom<LaunchOptions>((value) => typeof value === 'object' && value !== null).optional(),
  columns: z.record(z.string(), SettingsSchema.extend({ baseUrl: HttpUrlSchema.optional(), environment: EnvironmentSchema }).strict()).optional(),
  cards: z.record(z.string(), CardAddressSchema.extend({ languages: z.partialRecord(LangSchema, CardAddressSchema).optional() }).strict()).optional(),
  languages: z.partialRecord(LangSchema, LanguageSettingsSchema).optional(),
  replays: z.record(z.string().regex(/^[\p{L}\p{N}_-]+$/u, 'may only use letters, digits, "-" and "_"'), ReplayPlanSchema).optional(),
  affected: AffectedSettingsSchema.optional(),
  coverage: CoverageSettingsSchema.optional(),
}).strict()

const DESKTOP = { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, isMobile: false }
const TABLET = { viewport: { width: 820, height: 1180 }, deviceScaleFactor: 2, isMobile: true }
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true }
const DEVICE_BY_FRAME = { desktop: DESKTOP, tablet: TABLET, mobile: PHONE, phone: PHONE } as const
const REGION_BY_LANG = {
  ko: { locale: 'ko-KR', timezone: 'Asia/Seoul' },
  ja: { locale: 'ja-JP', timezone: 'Asia/Tokyo' },
  en: { locale: 'en-US', timezone: 'UTC' },
} as const
const DEFAULT_NOW = '2026-01-01T03:00:00Z'

export function parseCaptureConfig(raw: unknown, displayName: string): CaptureConfig {
  const parsed = CaptureConfigSchema.safeParse(raw)
  if (parsed.success) return parsed.data
  const issues = parsed.error.issues.map((issue) => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`)
  throw new UsageError(`${displayName} is not a valid capture config\n${issues.join('\n')}`)
}

export function parseShotLabels(labels: { environment?: string; build?: string }): { environment?: string; build?: string } {
  const parsed = ShotSchema.pick({ environment: true, build: true }).safeParse(labels)
  if (parsed.success) return parsed.data
  const [issue] = parsed.error.issues
  throw new UsageError(`featuremap capture: --${issue!.path.join('.')} ${issue!.message}`)
}

export async function loadCaptureConfig(root: string, explicitFile: string | undefined, command = 'capture'): Promise<CaptureConfig> {
  const file = explicitFile ?? path.join(root, CAPTURE_CONFIG_FILE)
  const exists = await stat(file).then((info) => info.isFile(), () => false)
  if (!exists) {
    if (explicitFile) throw new UsageError(`featuremap ${command}: config not found: ${explicitFile}`)
    return {}
  }
  const module = (await import(pathToFileURL(file).href)) as { default?: unknown }
  return parseCaptureConfig(module.default, path.basename(file))
}

export function ownValue<T>(record: Record<string, T> | undefined, key: string): T | undefined {
  return record && Object.hasOwn(record, key) ? record[key] : undefined
}

export interface SettingsInLanguage {
  language: Language
  shared: CaptureSettings
  specific: CaptureSettings
}

export function resolveSettings(
  config: CaptureConfig,
  meta: Meta,
  column: Column,
  specific: CaptureSettings = {},
  inLanguage: SettingsInLanguage = { language: meta.lang, shared: {}, specific: {} },
): ResolvedSettings {
  const ofLanguage = [inLanguage.shared, inLanguage.specific]
  const layers: CaptureSettings[] = [config, ownValue(config.columns, column.key) ?? {}, inLanguage.shared, specific, inLanguage.specific]
  const pick = <K extends keyof CaptureSettings>(key: K) =>
    layers.reduce<CaptureSettings[K] | undefined>((value, layer) => layer[key] ?? value, undefined)
  const steps = (key: 'beforeOpen' | 'afterOpen') => layers.flatMap((layer) => layer[key] ?? [])
  const device = DEVICE_BY_FRAME[column.frame ?? meta.frame]
  const localeOf = (settings: readonly CaptureSettings[]) => settings.findLast(({ locale }) => locale !== undefined)?.locale
  const isDefaultLanguage = inLanguage.language === meta.lang
  return {
    viewport: pick('viewport') ?? device.viewport,
    deviceScaleFactor: pick('deviceScaleFactor') ?? device.deviceScaleFactor,
    isMobile: pick('isMobile') ?? device.isMobile,
    locale: localeOf(ofLanguage) ?? (isDefaultLanguage ? pick('locale') : undefined) ?? REGION_BY_LANG[inLanguage.language].locale,
    timezone: pick('timezone') ?? REGION_BY_LANG[meta.lang].timezone,
    theme: pick('theme') ?? 'light',
    userAgent: pick('userAgent'),
    now: pick('now') ?? DEFAULT_NOW,
    waitFor: pick('waitFor'),
    mask: layers.flatMap((layer) => layer.mask ?? []),
    hide: layers.flatMap((layer) => layer.hide ?? []),
    maxDiffPixels: pick('maxDiffPixels') ?? 0,
    imageFormat: pick('imageFormat') ?? 'webp',
    allowRedirect: pick('allowRedirect') ?? false,
    stepTimeout: pick('stepTimeout'),
    reducedMotion: pick('reducedMotion'),
    beforeOpen: steps('beforeOpen'),
    afterOpen: steps('afterOpen'),
  }
}
