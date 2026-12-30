import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import {
  loadFeatureMap,
  loadMapSource,
  resolveTarget,
  toFeatureMap,
  type FeatureMapDocument,
  type Language,
  type MapSource,
  type ResolvedTarget,
} from '@featuremap/schema'
import { openBrowserFor, type CaptureBrowser, type OpenCaptureBrowser, type ShotOutcome } from '../capture/browser.js'
import { loadCaptureConfig, parseShotLabels } from '../capture/config.js'
import { fingerprintOf, isCompressedCopy, type DecodedImage } from '../capture/fingerprint.js'
import { formatForFile, isLossy } from '../capture/image-format.js'
import { withMapLock } from '../capture/map-lock.js'
import { planCaptures, type CaptureShot, type CaptureSkip, type CaptureTarget } from '../capture/plan.js'
import { keepOriginal, readOriginal } from '../capture/originals.js'
import { readAhead } from '../capture/read-ahead.js'
import { findSmallDifference, hasSamePixels, type PixelDifference } from '../capture/same-pixels.js'
import {
  chooseImagePath,
  findUnusedImage,
  placeOfImage,
  placeOfTranslatedImage,
  readCurrentImage,
  updateView,
  writeImage,
  type ImagePlace,
  type Shot,
} from '../capture/store.js'
import { findTranslatedView, saveTranslatedImage, type TranslatedImage } from '../capture/translated-view.js'
import { AFFECTED_OPTIONS, describeBlindSpots, reportAffectedCards } from '../git/affected.js'
import { assertHttpUrl, formatDate, requirePath, UsageError, type CliIo } from '../io.js'
import { parseLanguage } from '../translations.js'

type Kept =
  | { status: 'saved'; image: string; unusedImage?: string }
  | { status: 'unchanged'; image: string; ignored?: PixelDifference; sameAsDefault?: true; unusedImage?: string }

type Skipped = { status: 'skipped'; reason: string }

export type CaptureResult = { card: string; column: string; language?: Language } & (
  | Kept
  | Skipped
  | { status: 'failed'; reason: string }
)

const DEFAULT_CONCURRENCY = 3
const here = path.dirname(fileURLToPath(import.meta.url))

function describeDifference({ pixels, share, largestStep }: PixelDifference): string {
  return `${pixels} different pixel${pixels === 1 ? '' : 's'} (${(share * 100).toFixed(4)}% of the image, by up to ${largestStep} of 255)`
}

function describe(result: CaptureResult): string {
  const name = [result.card, result.column, ...(result.language ? [result.language] : [])].join(' · ')
  const unused = 'unusedImage' in result && result.unusedImage ? ` (${result.unusedImage} is no longer used)` : ''
  switch (result.status) {
    case 'saved':
      return `✓ ${name}: saved ${result.image}${unused}`
    case 'unchanged':
      return `= ${name}: ${result.sameAsDefault ? 'same as the default image' : 'unchanged'}${result.ignored ? `, ignored ${describeDifference(result.ignored)}` : ''}${unused}`
    case 'skipped':
      return `- ${name}: skipped, ${result.reason}`
    case 'failed':
      return `✗ ${name}: ${result.reason}`
  }
}

type Attempt = { shot: CaptureShot; outcome: ShotOutcome } | { skipped: string }
type Taken = Extract<ShotOutcome, { ok: true }>

async function attempt(browser: CaptureBrowser, item: CaptureShot | CaptureSkip): Promise<Attempt> {
  return item.kind === 'skip' ? { skipped: item.reason } : { shot: item, outcome: await browser.shoot(item) }
}

async function keepAttempt(
  target: string,
  item: CaptureShot | CaptureSkip,
  attempted: Attempt,
  browser: CaptureBrowser,
  checkedAt: string,
): Promise<CaptureResult> {
  const identity = { card: item.cardId, column: item.column, ...(item.isTranslation ? { language: item.language } : {}) }
  if ('skipped' in attempted) return { ...identity, status: 'skipped', reason: attempted.skipped }
  const { shot, outcome } = attempted
  if (!outcome.ok) return { ...identity, status: 'failed', reason: outcome.reason }

  try {
    const resolved = await resolveTarget(target)
    const kept = await withMapLock(resolved.entry, async () => {
      const source = await loadMapSource(target)
      const map: OpenMap = { resolved, source, document: toFeatureMap(source), browser }
      const keep = shot.isTranslation ? keepTranslated : keepDefault
      return keep(map, { planned: shot, taken: outcome, checkedAt })
    })
    return { ...identity, ...kept }
  } catch (error) {
    return { ...identity, status: 'failed', reason: `could not save: ${error instanceof Error ? error.message : String(error)}` }
  }
}

function findView({ flows }: FeatureMapDocument, { cardId, column }: CaptureTarget) {
  return flows.flatMap(({ cards }) => cards).find(({ id }) => id === cardId)?.views?.[column]
}

type Change = { isChanged: true; fingerprint: string } | { isChanged: false; ignored?: PixelDifference }

interface SavedImage {
  bytes: Buffer
  fingerprint: string | undefined
}

async function decodeOriginal(browser: CaptureBrowser, map: ResolvedTarget, fingerprint: string | undefined): Promise<DecodedImage | null> {
  const original = fingerprint === undefined ? null : await readOriginal(map, fingerprint)
  const decoded = original && (await browser.decode(original))
  return decoded && fingerprintOf(decoded) === fingerprint ? decoded : null
}

async function compareWithinTolerance(
  browser: CaptureBrowser,
  map: ResolvedTarget,
  previous: SavedImage,
  taken: DecodedImage,
  maxDiffPixels: number,
): Promise<{ ignored?: PixelDifference } | null> {
  const shown = await browser.decode(previous.bytes)
  if (shown?.width !== taken.width || shown.pixels.length !== taken.pixels.length) return null
  const before = isLossy(previous.bytes) ? await decodeOriginal(browser, map, previous.fingerprint) : shown
  if (!before) return null
  const [beforePixels, takenPixels] = [Buffer.from(before.pixels, 'base64'), Buffer.from(taken.pixels, 'base64')]
  if (hasSamePixels(beforePixels, takenPixels)) return {}
  const ignored = findSmallDifference(beforePixels, takenPixels, maxDiffPixels)
  return ignored && { ignored }
}

async function readChange(
  browser: CaptureBrowser,
  map: ResolvedTarget,
  document: FeatureMapDocument,
  png: Buffer,
  previous: SavedImage | null,
  maxDiffPixels: number,
): Promise<Change> {
  if (previous && (await browser.isSameScreen(previous.bytes, png))) return { isChanged: false }
  const decoded = await browser.decode(png)
  if (!decoded) throw new Error('the browser could not decode its own screenshot')
  const fingerprint = fingerprintOf(decoded)
  const changed: Change = { isChanged: true, fingerprint }
  if (previous?.fingerprint === fingerprint) {
    const isCopy = isCompressedCopy({ ...previous, decoded: await browser.decode(previous.bytes) }, { decoded, fingerprint })
    if (!isCopy) return changed
    if ((await readOriginal(map, fingerprint)) === null) await keepOriginal(map, document, fingerprint, png)
    return { isChanged: false }
  }
  if (!previous || (maxDiffPixels === 0 && !isLossy(previous.bytes))) return changed
  const same = await compareWithinTolerance(browser, map, previous, decoded, maxDiffPixels)
  return same ? { isChanged: false, ...same } : changed
}

interface ShownImage {
  image?: string | undefined
  checkedAt?: string | undefined
  shot?: Shot | undefined
}

async function readSavedImage(root: string, view: ShownImage | null | undefined): Promise<SavedImage | null> {
  const bytes = await readCurrentImage(root, view?.image)
  return bytes && { bytes, fingerprint: view?.shot?.fingerprint }
}

interface TakenShot {
  planned: CaptureShot
  taken: Taken
  checkedAt: string
}

interface OpenMap {
  resolved: ResolvedTarget
  source: MapSource
  document: FeatureMapDocument
  browser: CaptureBrowser
}

interface SaveChanged {
  view: ShownImage | null | undefined
  place: ImagePlace
  save: (view: { image?: string; checkedAt: string; shot?: Shot }) => Promise<void>
}

async function keepIfChanged(
  { resolved, document, browser }: OpenMap,
  { planned, taken: { png, isMasked }, checkedAt }: TakenShot,
  { view, place, save }: SaveChanged,
): Promise<Kept> {
  const { maxDiffPixels } = planned.settings
  const image = await chooseImagePath(resolved.root, document, place)
  const change = await readChange(browser, resolved, document, png, await readSavedImage(resolved.root, view), maxDiffPixels)
  if (!change.isChanged) {
    if (!view?.checkedAt) await save({ ...(view?.image === undefined ? {} : { image: view.image }), ...(view?.shot ? { shot: view.shot } : {}), checkedAt })
    return { status: 'unchanged', image: view?.image ?? image, ...(change.ignored ? { ignored: change.ignored } : {}) }
  }
  const { environment, build } = planned
  const shot: Shot = {
    source: 'capture',
    ...(environment !== undefined ? { environment } : {}),
    ...(build !== undefined ? { build } : {}),
    capturedAt: checkedAt,
    verification: 'unchecked',
    masked: isMasked,
    fingerprint: change.fingerprint,
  }
  const bytes = await browser.encode(png, formatForFile(image, place.format))
  if (!bytes) throw new Error(`the screen is too large for ${path.extname(image)}. Set imageFormat: 'png' in the capture config, and a .png path if the card has one`)
  const unusedImage = await findUnusedImage(resolved.root, document, view?.image, image)
  if (maxDiffPixels > 0 || isLossy(bytes)) await keepOriginal(resolved, document, change.fingerprint, png)
  await writeImage(resolved.root, image, bytes)
  await save({ image, checkedAt, shot })
  return { status: 'saved', image, ...(unusedImage ? { unusedImage } : {}) }
}

function keepDefault(map: OpenMap, shot: TakenShot): Promise<Kept> {
  const { planned } = shot
  const view = findView(map.document, planned)
  const place = placeOfImage(planned, view?.image, planned.settings.imageFormat)
  return keepIfChanged(map, shot, { view, place, save: (saved) => updateView(map.resolved, planned, saved) })
}

async function keepTranslated(map: OpenMap, shot: TakenShot): Promise<Kept | Skipped> {
  const { resolved, source, document, browser } = map
  const { planned, taken, checkedAt } = shot
  const defaultView = findView(document, planned)
  const { lang } = document.meta
  if (!defaultView?.image) return { status: 'skipped', reason: `the card has no ${lang} image in this column yet. Capture ${lang} first` }
  const view = findTranslatedView(source, planned)
  const save = (saved: TranslatedImage) => saveTranslatedImage(resolved, source, planned, saved)

  const defaultImage = await readSavedImage(resolved.root, defaultView)
  const isSameAsDefault = defaultImage !== null && !(await readChange(browser, resolved, document, taken.png, defaultImage, 0)).isChanged
  if (isSameAsDefault) {
    const unusedImage = await findUnusedImage(resolved.root, document, view?.image, undefined)
    if (view?.image || !view?.sameAsDefault) await save({ sameAsDefault: true, checkedAt })
    return { status: 'unchanged', image: defaultView.image, sameAsDefault: true, ...(unusedImage ? { unusedImage } : {}) }
  }
  const place = placeOfTranslatedImage(planned, { own: view?.image, default: defaultView.image }, lang, planned.settings.imageFormat)
  return keepIfChanged(map, shot, { view, place, save })
}

async function captureAll(
  target: string,
  plan: Array<CaptureShot | CaptureSkip>,
  concurrency: number,
  browser: CaptureBrowser,
  io: CliIo,
  report: (result: CaptureResult) => void,
): Promise<CaptureResult[]> {
  const results: CaptureResult[] = []
  try {
    for await (const [item, attempted] of readAhead(plan, concurrency, (next) => attempt(browser, next))) {
      const result = await keepAttempt(target, item, attempted, browser, formatDate(io.now()))
      results.push(result)
      report(result)
    }
  } finally {
    await browser.close()
  }
  return results
}

function parseConcurrency(value: string): number {
  const concurrency = Number(value)
  if (Number.isInteger(concurrency) && concurrency > 0) return concurrency
  throw new UsageError(`featuremap capture: --concurrency must be a whole number from 1 (got "${value}")`)
}

export async function captureCommand(
  args: string[],
  io: CliIo,
  openBrowser: OpenCaptureBrowser = openBrowserFor('capture'),
): Promise<number> {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      card: { type: 'string', multiple: true, default: [] },
      flow: { type: 'string', multiple: true, default: [] },
      column: { type: 'string', multiple: true, default: [] },
      lang: { type: 'string', multiple: true, default: [] },
      'base-url': { type: 'string' },
      environment: { type: 'string' },
      build: { type: 'string' },
      config: { type: 'string' },
      concurrency: { type: 'string' },
      affected: { type: 'boolean', default: false },
      ...AFFECTED_OPTIONS,
      json: { type: 'boolean', default: false },
    },
  })
  const target = path.resolve(io.cwd, requirePath(positionals, 'capture'))
  assertHttpUrl(values['base-url'], 'capture')
  const labels = parseShotLabels({ environment: values.environment, build: values.build })

  const onlyForAffected = { '--since': values.since, '--repo': values.repo, '--ignore': values.ignore[0], '--shared': values.shared[0] }
  const [misplaced] = Object.entries(onlyForAffected).find(([, value]) => value !== undefined) ?? []
  if (misplaced && !values.affected) throw new UsageError(`featuremap capture: ${misplaced} needs --affected`)
  const requestedConcurrency = values.concurrency === undefined ? undefined : parseConcurrency(values.concurrency)

  const document = await loadFeatureMap(target)
  const resolved = await resolveTarget(target)
  const { root } = resolved
  const config = await loadCaptureConfig(root, values.config && path.resolve(io.cwd, values.config))
  const selection = { cards: values.card, flows: values.flow, columns: values.column, languages: values.lang.map((value) => parseLanguage(value, 'capture')) }
  const affected = values.affected
    ? await reportAffectedCards(document, resolved, values, { command: 'capture', cwd: io.cwd, settings: config.affected })
    : undefined
  const affectedIds = affected && new Set(affected.cards.map(({ id }) => id))
  const plan = planCaptures(document, config, selection, { baseUrl: values['base-url'], ...labels }, affectedIds)
  if (affected && !values.json) io.stderr(describeBlindSpots(affected))

  const report = (result: CaptureResult) => {
    if (!values.json) (result.status === 'failed' ? io.stderr : io.stdout)(`${describe(result)}\n`)
  }
  const source = { searchFrom: [root, io.cwd, here], launchOptions: config.launchOptions }
  const concurrency = requestedConcurrency ?? config.concurrency ?? DEFAULT_CONCURRENCY
  const results = plan.length > 0 ? await captureAll(target, plan, concurrency, await openBrowser(source), io, report) : []

  const count = (status: CaptureResult['status']) => results.filter((result) => result.status === status).length
  const summary = { saved: count('saved'), unchanged: count('unchanged'), skipped: count('skipped'), failed: count('failed') }
  const ignored = results.filter((result) => result.status === 'unchanged' && result.ignored).length
  const ignoredNote = ignored > 0 ? ` (${ignored} with small differences that maxDiffPixels ignored)` : ''
  if (values.json) io.stdout(`${JSON.stringify({ ...summary, ...(ignored > 0 ? { ignored } : {}), results, ...(affected ? { affected } : {}) }, null, 2)}\n`)
  else io.stdout(`${summary.saved} saved, ${summary.unchanged} unchanged${ignoredNote}, ${summary.skipped} skipped, ${summary.failed} failed\n`)
  return summary.failed > 0 ? 1 : 0
}
