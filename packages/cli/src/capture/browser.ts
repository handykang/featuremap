import { createRequire } from 'node:module'
import path from 'node:path'
import type { Browser, BrowserContext, LaunchOptions, Page } from 'playwright'
import { UsageError } from '../io.js'
import type { ResolvedSettings } from './config.js'
import type { ImageFormat } from './image-format.js'
import { areFontsAndImagesReady, decodeInPage, seedRandom } from './in-page.js'
import type { CaptureShot } from './plan.js'
import { isSamePage } from './same-page.js'
import { hasSamePixels } from './same-pixels.js'

export type ShotOutcome = { ok: true; png: Buffer } | { ok: false; reason: string }

export interface EncodedShot {
  bytes: Uint8Array
  isSameAsBefore: boolean
}

export interface CaptureBrowser {
  shoot: (shot: CaptureShot) => Promise<ShotOutcome>
  encode: (png: Buffer, format: ImageFormat, previous: Buffer | null) => Promise<EncodedShot>
  close: () => Promise<void>
}

export type OpenCaptureBrowser = (options: {
  searchFrom: string[]
  launchOptions: LaunchOptions | undefined
}) => Promise<CaptureBrowser>

const PLAYWRIGHT_PACKAGES = ['playwright', '@playwright/test', 'playwright-core']
const INSTALL_HINT = 'npm i -D playwright && npx playwright install chromium'
const OPEN_TIMEOUT_MS = 30_000
const STEP_TIMEOUT_MS = 10_000
const NETWORK_QUIET_TIMEOUT_MS = 10_000
const SETTLE_INTERVAL_MS = 250
const SETTLE_UNCHANGED_SHOTS = 4
const SETTLE_MAX_SHOTS = 24
const MASK_COLOR = '#d4d4d8'
const ANSI_CODES = /\u001b\[[0-9;]*m/g

class ShotError extends Error {}

function loadChromium(searchFrom: readonly string[]): typeof import('playwright').chromium {
  for (const directory of searchFrom) {
    const require = createRequire(path.join(directory, 'noop.js'))
    for (const name of PLAYWRIGHT_PACKAGES) {
      let entry: string
      try {
        entry = require.resolve(name)
      } catch {
        continue
      }
      return (require(entry) as typeof import('playwright')).chromium
    }
  }
  throw new UsageError(`featuremap capture needs Playwright, which is not installed by default.\nRun: ${INSTALL_HINT}`)
}

async function launch(searchFrom: readonly string[], launchOptions: LaunchOptions | undefined): Promise<Browser> {
  const chromium = loadChromium(searchFrom)
  try {
    return await chromium.launch(launchOptions)
  } catch (error) {
    if (firstLine(error).includes("Executable doesn't exist")) {
      throw new UsageError('featuremap capture: the browser is not installed.\nRun: npx playwright install chromium')
    }
    throw new UsageError(`featuremap capture: could not start the browser: ${firstLine(error)}`)
  }
}

function messageLines(error: unknown): string[] {
  const message = error instanceof Error ? error.message : String(error)
  return message.replace(ANSI_CODES, '').split('\n').map((line) => line.trim())
}

function firstLine(error: unknown): string {
  return messageLines(error)[0]!
}

function describeFailure(error: unknown, url: string): string {
  const message = firstLine(error)
  if (error instanceof ShotError) return message
  if (message.includes('ERR_CONNECTION_REFUSED')) return `nothing is running at ${new URL(url).origin}`
  const waitedFor = messageLines(error).find((line) => line.startsWith('- waiting for'))
  return waitedFor ? `${message} (${waitedFor.slice(2)})` : message
}

function openContext(browser: Browser, settings: ResolvedSettings): Promise<BrowserContext> {
  return browser.newContext({
    viewport: settings.viewport,
    deviceScaleFactor: settings.deviceScaleFactor,
    isMobile: settings.isMobile,
    hasTouch: settings.isMobile,
    locale: settings.locale,
    timezoneId: settings.timezone,
    colorScheme: settings.theme,
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
  })
}

async function waitForQuietNetwork(page: Page): Promise<void> {
  await page.waitForLoadState('networkidle', { timeout: NETWORK_QUIET_TIMEOUT_MS }).catch(() => undefined)
}

async function waitForFontsAndImages(page: Page): Promise<void> {
  await page.waitForFunction(areFontsAndImagesReady, undefined, { timeout: OPEN_TIMEOUT_MS })
}

function assertStillOnAddress(page: Page, url: string): void {
  if (isSamePage(url, page.url())) return
  const { origin, pathname } = new URL(page.url())
  throw new ShotError(`redirected to ${origin}${pathname} (set allowRedirect if this is expected)`)
}

async function takeSettledScreenshot(page: Page, { mask, hide }: ResolvedSettings): Promise<Buffer> {
  const masked = mask.map((selector) => page.locator(selector))
  const style = hide.map((selector) => `${selector} { opacity: 0 !important }`).join('\n')
  const shoot = () =>
    page.screenshot({ animations: 'disabled', caret: 'hide', mask: masked, maskColor: MASK_COLOR, style })
  let latest = await shoot()
  let unchangedShots = 0
  for (let count = 1; count < SETTLE_MAX_SHOTS; count += 1) {
    await new Promise((resolve) => setTimeout(resolve, SETTLE_INTERVAL_MS))
    const next = await shoot()
    unchangedShots = next.equals(latest) ? unchangedShots + 1 : 0
    latest = next
    if (unchangedShots === SETTLE_UNCHANGED_SHOTS) return latest
  }
  throw new ShotError('the screen keeps changing: add the moving part to mask or hide, or stop it in afterOpen')
}

async function openAndShoot(browser: Browser, shot: CaptureShot): Promise<Buffer> {
  const { settings, url, baseUrl, cardId, column } = shot
  const context = await openContext(browser, settings)
  try {
    const page = await context.newPage()
    page.setDefaultTimeout(STEP_TIMEOUT_MS)
    const step = { page, context, baseUrl, cardId, column }
    const now = new Date(settings.now)
    await page.clock.setSystemTime(now)
    await page.addInitScript(seedRandom)
    for (const beforeOpen of settings.beforeOpen) await beforeOpen(step)

    const response = await page.goto(url, { waitUntil: 'load', timeout: OPEN_TIMEOUT_MS })
    if (response && response.status() >= 400) throw new ShotError(`HTTP ${response.status()} at ${url}`)
    await waitForQuietNetwork(page)
    if (!settings.allowRedirect) assertStillOnAddress(page, url)

    for (const afterOpen of settings.afterOpen) await afterOpen(step)
    if (settings.afterOpen.length > 0) await waitForQuietNetwork(page)
    if (settings.waitFor) await page.locator(settings.waitFor).first().waitFor({ state: 'visible' })
    await waitForFontsAndImages(page)
    if (!settings.allowRedirect && settings.afterOpen.length === 0) assertStillOnAddress(page, url)

    await page.clock.setFixedTime(now)
    return await takeSettledScreenshot(page, settings)
  } finally {
    await context.close()
  }
}

export const openPlaywrightBrowser: OpenCaptureBrowser = async ({ searchFrom, launchOptions }) => {
  const browser = await launch(searchFrom, launchOptions)
  const encoder = await browser.newPage().catch(async (error: unknown) => {
    await browser.close()
    throw error
  })
  return {
    shoot: (shot) =>
      openAndShoot(browser, shot).then(
        (png) => ({ ok: true, png }),
        (error: unknown) => ({ ok: false, reason: describeFailure(error, shot.url) }),
      ),
    encode: async (png, format, previous) => {
      const [after, before] = await encoder.evaluate(decodeInPage, [png.toString('base64'), previous?.toString('base64') ?? null])
      if (!after) throw new Error('the browser could not decode its own screenshot')
      const bytes = format === 'image/png' ? png : Buffer.from(after.losslessWebp, 'base64')
      const isSameAsBefore =
        before?.width === after.width &&
        hasSamePixels(Buffer.from(before.pixels, 'base64'), Buffer.from(after.pixels, 'base64'))
      return { bytes, isSameAsBefore }
    },
    close: () => browser.close(),
  }
}
