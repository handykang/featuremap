import { decodeWith } from '../capture/browser.js'
import type { DecodedImage } from '../capture/fingerprint.js'
import { ENCODINGS } from '../capture/image-format.js'
import { encodeInPage } from '../capture/in-page.js'
import { UsageError } from '../io.js'
import { launchChromium, type BrowserSource } from '../capture/launch.js'
import { compareWith, UndecodableImageError, type IsSameScreen } from '../capture/same-screen.js'

export interface TableBrowser {
  isSameScreen: IsSameScreen
  decode: (image: Buffer) => Promise<DecodedImage | null>
  toPng: (image: Buffer) => Promise<Buffer>
  drawSheet: (html: string) => Promise<Buffer>
  close: () => Promise<void>
}

export type OpenTableBrowser = (source: BrowserSource) => Promise<TableBrowser>

const PNG_SIGNATURE = Buffer.from('89504e470d0a1a0a', 'hex')
const SHEET_SCALE = 2
const LARGEST_SIDE = 16_000

export const openTableBrowser: OpenTableBrowser = async (source) => {
  const browser = await launchChromium('pr-table', source)
  return {
    isSameScreen: async (before, after) => {
      const page = await browser.newPage()
      try {
        return await compareWith(page)(before, after)
      } catch (error) {
        if (error instanceof UndecodableImageError) return false
        throw error
      } finally {
        await page.close()
      }
    },
    decode: async (image) => {
      const page = await browser.newPage()
      try {
        return await decodeWith(page)(image)
      } finally {
        await page.close()
      }
    },
    toPng: async (image) => {
      if (image.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)) return image
      const page = await browser.newPage()
      try {
        const png = await page.evaluate(encodeInPage, { base64: image.toString('base64'), ...ENCODINGS.png })
        if (png === null) throw new UsageError('featuremap pr-table: an image is too large to turn into PNG')
        return Buffer.from(png, 'base64')
      } finally {
        await page.close()
      }
    },
    drawSheet: async (html) => {
      const measuring = await browser.newPage()
      await measuring.setContent(html, { waitUntil: 'load' })
      const size = await measuring.locator('body').boundingBox()
      await measuring.close()
      const viewport = { width: Math.ceil(size!.width), height: Math.ceil(size!.height) }
      const deviceScaleFactor = Math.min(SHEET_SCALE, LARGEST_SIDE / Math.max(viewport.width, viewport.height))
      const page = await browser.newPage({ viewport, deviceScaleFactor })
      await page.setContent(html, { waitUntil: 'load' })
      return page.screenshot({ fullPage: true })
    },
    close: () => browser.close(),
  }
}
