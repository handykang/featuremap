import type { Browser, BrowserContext, Page } from 'playwright'
import type { ResolvedSettings } from './config.js'
import type { ImageFormat } from './image-format.js'
import { areFontsAndImagesReady, convertInPage, decodeInPage, seedRandom } from './in-page.js'
import type { CaptureShot } from './plan.js'
import { firstLine, launchChromium, messageLines, type BrowserSource } from './launch.js'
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

export type OpenCaptureBrowser = (source: BrowserSource) => Promise<CaptureBrowser>

const OPEN_TIMEOUT_MS = 30_000
const STEP_TIMEOUT_MS = 10_000
const NETWORK_QUIET_TIMEOUT_MS = 10_000
const SETTLE_INTERVAL_MS = 250
const SETTLE_UNCHANGED_SHOTS = 4
const SETTLE_MAX_SHOTS = 24
const MASK_COLOR = '#d4d4d8'

class ShotError extends Error {}

export function describeFailure(error: unknown, url: string): string {
  const message = firstLine(error)
  if (error instanceof ShotError) return message
  if (message.includes('ERR_CONNECTION_REFUSED')) return `nothing is running at ${new URL(url).origin}`
  const waitedFor = messageLines(error).find((line) => line.startsWith('- waiting for'))
  return waitedFor ? `${message} (${waitedFor.slice(2)})` : message
}

export function openContext(
  browser: Browser,
  settings: ResolvedSettings,
  defaultMotion: 'reduce' | 'no-preference' = 'reduce',
): Promise<BrowserContext> {
  return browser.newContext({
    viewport: settings.viewport,
    deviceScaleFactor: settings.deviceScaleFactor,
    isMobile: settings.isMobile,
    hasTouch: settings.isMobile,
    locale: settings.locale,
    timezoneId: settings.timezone,
    colorScheme: settings.theme,
    reducedMotion: settings.reducedMotion ?? defaultMotion,
    serviceWorkers: 'block',
  })
}

export async function waitForQuietNetwork(page: Page): Promise<void> {
  await page.waitForLoadState('networkidle', { timeout: NETWORK_QUIET_TIMEOUT_MS }).catch(() => undefined)
}

export async function waitForFontsAndImages(page: Page): Promise<void> {
  await page.waitForFunction(areFontsAndImagesReady, undefined, { timeout: OPEN_TIMEOUT_MS })
}

function assertStillOnAddress(page: Page, url: string): void {
  if (isSamePage(url, page.url())) return
  const { origin, pathname } = new URL(page.url())
  throw new ShotError(`redirected to ${origin}${pathname} (set allowRedirect if this is expected)`)
}

type IsSameScreen = (before: Buffer, after: Buffer) => Promise<boolean>

function compareWith(encoder: Page): IsSameScreen {
  return async (before, after) => {
    if (before.equals(after)) return true
    const [decodedBefore, decodedAfter] = await encoder.evaluate(decodeInPage, [before.toString('base64'), after.toString('base64')])
    if (!decodedAfter) throw new Error('the browser could not decode its own screenshot')
    return (
      decodedBefore?.width === decodedAfter.width &&
      hasSamePixels(Buffer.from(decodedBefore.pixels, 'base64'), Buffer.from(decodedAfter.pixels, 'base64'))
    )
  }
}

async function takeSettledScreenshot(page: Page, { mask, hide }: ResolvedSettings, isSameScreen: IsSameScreen): Promise<Buffer> {
  const masked = mask.map((selector) => page.locator(selector))
  const style = hide.map((selector) => `${selector} { opacity: 0 !important }`).join('\n')
  const shoot = () =>
    page.screenshot({ animations: 'disabled', caret: 'hide', mask: masked, maskColor: MASK_COLOR, style })
  let settled = await shoot()
  let unchangedShots = 0
  for (let count = 1; count < SETTLE_MAX_SHOTS; count += 1) {
    await new Promise((resolve) => setTimeout(resolve, SETTLE_INTERVAL_MS))
    const next = await shoot()
    if (await isSameScreen(settled, next)) {
      unchangedShots += 1
      if (unchangedShots === SETTLE_UNCHANGED_SHOTS) return settled
    } else {
      settled = next
      unchangedShots = 0
    }
  }
  throw new ShotError('the screen keeps changing: add the moving part to mask or hide, or stop it in afterOpen')
}

async function openAndShoot(browser: Browser, shot: CaptureShot, isSameScreen: IsSameScreen): Promise<Buffer> {
  const { settings, url, baseUrl, cardId, column } = shot
  const context = await openContext(browser, settings)
  try {
    const page = await context.newPage()
    page.setDefaultTimeout(settings.stepTimeout ?? STEP_TIMEOUT_MS)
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
    return await takeSettledScreenshot(page, settings, isSameScreen)
  } finally {
    await context.close()
  }
}

export const openPlaywrightBrowser: OpenCaptureBrowser = async ({ searchFrom, launchOptions }) => {
  const browser = await launchChromium('capture', { searchFrom, launchOptions })
  const encoder = await browser.newPage().catch(async (error: unknown) => {
    await browser.close()
    throw error
  })
  const isSameScreen = compareWith(encoder)
  return {
    shoot: (shot) =>
      openAndShoot(browser, shot, isSameScreen).then(
        (png) => ({ ok: true, png }),
        (error: unknown) => ({ ok: false, reason: describeFailure(error, shot.url) }),
      ),
    encode: async (png, format, previous) => {
      const isSameAsBefore = previous !== null && (await isSameScreen(previous, png))
      if (format === 'image/png') return { bytes: png, isSameAsBefore }
      const converted = await encoder.evaluate(convertInPage, { base64: png.toString('base64'), type: format })
      return { bytes: Buffer.from(converted, 'base64'), isSameAsBefore }
    },
    close: () => browser.close(),
  }
}
