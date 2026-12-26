import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { loadFeatureMap, resolveTarget } from '@featuremap/schema'
import { openPlaywrightBrowser, type CaptureBrowser, type OpenCaptureBrowser, type ShotOutcome } from '../capture/browser.js'
import { loadCaptureConfig } from '../capture/config.js'
import { imageFormatOf } from '../capture/image-format.js'
import { planCaptures, type CaptureShot, type CaptureSkip, type CaptureTarget } from '../capture/plan.js'
import { readAhead } from '../capture/read-ahead.js'
import { chooseImagePath, readCurrentImage, saveShot } from '../capture/store.js'
import { formatDate, requirePath, UsageError, type CliIo } from '../io.js'

export type CaptureResult = { card: string; column: string } & (
  | { status: 'saved'; image: string }
  | { status: 'unchanged'; image: string }
  | { status: 'skipped'; reason: string }
  | { status: 'failed'; reason: string }
)

const SIMULTANEOUS_SHOTS = 3
const here = path.dirname(fileURLToPath(import.meta.url))

function describe(result: CaptureResult): string {
  const name = `${result.card} · ${result.column}`
  switch (result.status) {
    case 'saved':
      return `✓ ${name}: saved ${result.image}`
    case 'unchanged':
      return `= ${name}: unchanged`
    case 'skipped':
      return `- ${name}: skipped, ${result.reason}`
    case 'failed':
      return `✗ ${name}: ${result.reason}`
  }
}

function assertHttpUrl(value: string | undefined): void {
  if (value === undefined || (URL.canParse(value) && /^https?:$/.test(new URL(value).protocol))) return
  throw new UsageError(`featuremap capture: --base-url must be an http(s) URL (got "${value}")`)
}

type Attempt = ShotOutcome | { skipped: string }

function attempt(browser: CaptureBrowser, item: CaptureShot | CaptureSkip): Promise<Attempt> {
  return item.kind === 'skip' ? Promise.resolve({ skipped: item.reason }) : browser.shoot(item)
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
  if (!attempted.ok) return { ...identity, status: 'failed', reason: attempted.reason }

  try {
    return { ...identity, ...(await keepShot(target, item, attempted.png, browser, checkedAt)) }
  } catch (error) {
    return { ...identity, status: 'failed', reason: `could not save: ${error instanceof Error ? error.message : String(error)}` }
  }
}

async function keepShot(
  target: string,
  item: CaptureTarget,
  png: Buffer,
  browser: CaptureBrowser,
  checkedAt: string,
): Promise<{ status: 'saved' | 'unchanged'; image: string }> {
  const resolved = await resolveTarget(target)
  const document = await loadFeatureMap(target)
  const image = await chooseImagePath(resolved.root, document, item)
  const previous = await readCurrentImage(resolved.root, item)
  const { bytes, isSameAsBefore } = await browser.encode(png, imageFormatOf(image) ?? 'image/png', previous)
  if (isSameAsBefore) return { status: 'unchanged', image: item.image ?? image }
  await saveShot(resolved, item, { image, bytes, checkedAt })
  return { status: 'saved', image }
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
      config: { type: 'string' },
      json: { type: 'boolean', default: false },
    },
  })
  const target = path.resolve(io.cwd, requirePath(positionals, 'capture'))
  assertHttpUrl(values['base-url'])

  const document = await loadFeatureMap(target)
  const { root } = await resolveTarget(target)
  const config = await loadCaptureConfig(root, values.config && path.resolve(io.cwd, values.config))
  const selection = { cards: values.card, flows: values.flow, columns: values.column }
  const plan = planCaptures(document, config, selection, values['base-url'])

  const results: CaptureResult[] = []
  const browser = await openBrowser({ searchFrom: [root, io.cwd, here], launchOptions: config.launchOptions })
  try {
    for await (const [item, attempted] of readAhead(plan, SIMULTANEOUS_SHOTS, (next) => attempt(browser, next))) {
      const result = await keepAttempt(target, item, attempted, browser, formatDate(io.now()))
      results.push(result)
      if (!values.json) (result.status === 'failed' ? io.stderr : io.stdout)(`${describe(result)}\n`)
    }
  } finally {
    await browser.close()
  }

  const count = (status: CaptureResult['status']) => results.filter((result) => result.status === status).length
  const summary = { saved: count('saved'), unchanged: count('unchanged'), skipped: count('skipped'), failed: count('failed') }
  if (values.json) io.stdout(`${JSON.stringify({ ...summary, results }, null, 2)}\n`)
  else io.stdout(`${summary.saved} saved, ${summary.unchanged} unchanged, ${summary.skipped} skipped, ${summary.failed} failed\n`)
  return summary.failed > 0 ? 1 : 0
}
