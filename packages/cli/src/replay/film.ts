import type { Page } from 'playwright'
import { launchChromium, type BrowserSource } from '../capture/launch.js'
import { loadEveryImage } from '../capture/in-page.js'
import { readAhead } from '../capture/read-ahead.js'
import { UsageError } from '../io.js'

export interface FilmOptions {
  url: string
  replayId: string
  size: { width: number; height: number }
  fps: number
  theme: 'light' | 'dark'
  onFrame: (png: Buffer) => Promise<void>
}

interface ReplayWindow {
  __FEATUREMAP_PRESENT__?: { replayId: string; theme: 'light' | 'dark' }
  __FEATUREMAP_REPLAY__?: { duration: number; showFrame: (seconds: number) => Promise<void> }
}

const LAYOUT_SHORT_SIDE = 720
const READY_TIMEOUT_MS = 30_000
const SIMULTANEOUS_PAGES = 4

export function layoutFor({ width, height }: FilmOptions['size']) {
  const scale = Math.min(width, height) / LAYOUT_SHORT_SIDE
  return {
    viewport: { width: Math.round(width / scale), height: Math.round(height / scale) },
    deviceScaleFactor: scale,
  }
}

async function openReplay(page: Page, { url, replayId, theme }: FilmOptions): Promise<number> {
  await page.addInitScript((present) => {
    ;(globalThis as ReplayWindow).__FEATUREMAP_PRESENT__ = present
  }, { replayId, theme })
  await page.goto(url)
  await page
    .waitForFunction(() => (globalThis as ReplayWindow).__FEATUREMAP_REPLAY__ !== undefined, undefined, { timeout: READY_TIMEOUT_MS })
    .catch(() => {
      throw new UsageError(`featuremap video: the replay "${replayId}" did not load`)
    })
  await page.waitForFunction(loadEveryImage, undefined, { timeout: READY_TIMEOUT_MS }).catch(() => undefined)
  return page.evaluate(() => (globalThis as ReplayWindow).__FEATUREMAP_REPLAY__!.duration)
}

export async function filmReplay(source: BrowserSource, options: FilmOptions): Promise<{ seconds: number; frames: number }> {
  const { size, fps, onFrame } = options
  const browser = await launchChromium('video', source)
  try {
    const pages = await Promise.all(
      Array.from({ length: SIMULTANEOUS_PAGES }, async () => {
        const context = await browser.newContext({ ...layoutFor(size), colorScheme: options.theme, reducedMotion: 'no-preference' })
        const page = await context.newPage()
        return { page, seconds: await openReplay(page, options) }
      }),
    )
    const { seconds } = pages[0]!
    const frames = Array.from({ length: Math.max(1, Math.round(seconds * fps)) }, (_, frame) => frame)
    const shoot = async (frame: number) => {
      const { page } = pages[frame % pages.length]!
      await page.evaluate((time) => (globalThis as ReplayWindow).__FEATUREMAP_REPLAY__!.showFrame(time), frame / fps)
      return page.screenshot({ animations: 'disabled', caret: 'hide' })
    }
    for await (const [, png] of readAhead(frames, pages.length, shoot)) await onFrame(png)
    return { seconds, frames: frames.length }
  } finally {
    await browser.close()
  }
}
