import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { loadFeatureMap, resolveTarget, type FeatureMapDocument, type ResolvedTarget } from '@featuremap/schema'
import { openPlaywrightBrowser, type CaptureBrowser, type OpenCaptureBrowser, type ShotOutcome } from '../capture/browser.js'
import { loadCaptureConfig, parseShotLabels } from '../capture/config.js'
import { fingerprintOf, isCompressedCopy, type DecodedImage } from '../capture/fingerprint.js'
import { imageFormatOf, isLossy } from '../capture/image-format.js'
import { withMapLock } from '../capture/map-lock.js'
import { planCaptures, type CaptureShot, type CaptureSkip, type CaptureTarget } from '../capture/plan.js'
import { keepOriginal, readOriginal } from '../capture/originals.js'
import { readAhead } from '../capture/read-ahead.js'
import { findSmallDifference, hasSamePixels, type PixelDifference } from '../capture/same-pixels.js'
import { chooseImagePath, findUnusedImage, markChecked, readCurrentImage, saveShot, type Shot } from '../capture/store.js'
import { AFFECTED_OPTIONS, describeBlindSpots, reportAffectedCards } from '../git/affected.js'
import { assertHttpUrl, formatDate, requirePath, UsageError, type CliIo } from '../io.js'

type Kept =
  | { status: 'saved'; image: string; unusedImage?: string }
  | { status: 'unchanged'; image: string; ignored?: PixelDifference }

export type CaptureResult = { card: string; column: string } & (
  | Kept
  | { status: 'skipped'; reason: string }
  | { status: 'failed'; reason: string }
)

const DEFAULT_CONCURRENCY = 3
const here = path.dirname(fileURLToPath(import.meta.url))

function describeDifference({ pixels, share, largestStep }: PixelDifference): string {
  return `${pixels} different pixel${pixels === 1 ? '' : 's'} (${(share * 100).toFixed(4)}% of the image, by up to ${largestStep} of 255)`
}

function describe(result: CaptureResult): string {
  const name = `${result.card} · ${result.column}`
  switch (result.status) {
    case 'saved':
      return `✓ ${name}: saved ${result.image}${result.unusedImage ? ` (${result.unusedImage} is no longer used)` : ''}`
    case 'unchanged':
      return `= ${name}: unchanged${result.ignored ? `, ignored ${describeDifference(result.ignored)}` : ''}`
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
  const identity = { card: item.cardId, column: item.column }
  if ('skipped' in attempted) return { ...identity, status: 'skipped', reason: attempted.skipped }
  const { shot, outcome } = attempted
  if (!outcome.ok) return { ...identity, status: 'failed', reason: outcome.reason }

  try {
    const resolved = await resolveTarget(target)
    const kept = await withMapLock(resolved.entry, () => keepShot(resolved, target, shot, outcome, browser, checkedAt))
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
    if (maxDiffPixels > 0) await keepOriginal(map, document, fingerprint, png)
    return { isChanged: false }
  }
  if (!previous || maxDiffPixels === 0) return changed
  const same = await compareWithinTolerance(browser, map, previous, decoded, maxDiffPixels)
  return same ? { isChanged: false, ...same } : changed
}

async function keepShot(
  resolved: ResolvedTarget,
  target: string,
  planned: CaptureShot,
  { png, isMasked }: Taken,
  browser: CaptureBrowser,
  checkedAt: string,
): Promise<Kept> {
  const document = await loadFeatureMap(target)
  const view = findView(document, planned)
  const item = { ...planned, image: view?.image }
  const image = await chooseImagePath(resolved.root, document, item)
  const previous = await readCurrentImage(resolved.root, item)
  const { maxDiffPixels } = planned.settings
  const saved = previous && { bytes: previous, fingerprint: view?.shot?.fingerprint }
  const change = await readChange(browser, resolved, document, png, saved, maxDiffPixels)
  if (!change.isChanged) {
    if (!view?.checkedAt) await markChecked(resolved, item, checkedAt)
    return { status: 'unchanged', image: item.image ?? image, ...(change.ignored ? { ignored: change.ignored } : {}) }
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
  const bytes = await browser.encode(png, imageFormatOf(image) ?? 'image/png')
  const unusedImage = await findUnusedImage(resolved.root, document, item.image, image)
  if (maxDiffPixels > 0) await keepOriginal(resolved, document, change.fingerprint, png)
  await saveShot(resolved, item, { image, bytes, checkedAt, shot })
  return { status: 'saved', image, ...(unusedImage ? { unusedImage } : {}) }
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
  openBrowser: OpenCaptureBrowser = openPlaywrightBrowser,
): Promise<number> {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      card: { type: 'string', multiple: true, default: [] },
      flow: { type: 'string', multiple: true, default: [] },
      column: { type: 'string', multiple: true, default: [] },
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
  const selection = { cards: values.card, flows: values.flow, columns: values.column }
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
