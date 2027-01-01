import type { Page } from 'playwright'
import { launchChromium, type BrowserSource } from './capture/launch.js'
import { UsageError } from './io.js'

export interface FlowImageOptions {
  url: string
  flowId: string
  theme: 'light' | 'dark'
  out: string
}

interface ThemeWindow {
  localStorage: { setItem: (key: string, value: string) => void }
}

const SCREEN = { width: 1440, height: 900 }
const OPEN_TIMEOUT_MS = 30_000
const SAVE_TIMEOUT_MS = 120_000
const REASONS: Record<string, string> = {
  tooLarge: 'the flow is too large for one image',
  failed: 'the browser could not make the image',
}

async function waitForResult(page: Page): Promise<{ status: string; leftOut: number }> {
  const notice = page.locator('[data-flow-image-notice]:not([data-flow-image-notice="making"])')
  await notice.waitFor({ timeout: SAVE_TIMEOUT_MS })
  return {
    status: (await notice.getAttribute('data-flow-image-notice')) ?? 'failed',
    leftOut: Number(await notice.getAttribute('data-left-out')),
  }
}

export async function saveFlowImage(source: BrowserSource, { url, flowId, theme, out }: FlowImageOptions): Promise<{ leftOut: number }> {
  const browser = await launchChromium('image', source)
  try {
    const context = await browser.newContext({ viewport: SCREEN, colorScheme: theme, reducedMotion: 'reduce' })
    const page = await context.newPage()
    await page.addInitScript((chosen) => {
      ;(globalThis as unknown as ThemeWindow).localStorage.setItem('featuremap:theme', chosen)
    }, theme)
    await page.goto(url)
    const button = page.locator(`[data-flow-image=${JSON.stringify(flowId)}]`)
    await button.waitFor({ timeout: OPEN_TIMEOUT_MS }).catch(() => {
      throw new UsageError(`featuremap image: the flow "${flowId}" did not load`)
    })
    await button.focus()
    await page.keyboard.press('Enter')
    const downloading = page.waitForEvent('download', { timeout: SAVE_TIMEOUT_MS }).catch(() => null)
    await page.getByRole('menuitem').first().click()
    const { status, leftOut } = await waitForResult(page)
    if (status !== 'saved') throw new UsageError(`featuremap image: ${REASONS[status] ?? REASONS.failed}`)
    const download = await downloading
    if (!download) throw new UsageError(`featuremap image: ${REASONS.failed}`)
    await download.saveAs(out)
    return { leftOut }
  } finally {
    await browser.close()
  }
}
