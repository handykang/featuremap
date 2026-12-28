import type { Page } from 'playwright'
import { decodeInPage } from './in-page.js'
import { hasSamePixels } from './same-pixels.js'

export type IsSameScreen = (before: Buffer, after: Buffer) => Promise<boolean>

export class UndecodableImageError extends Error {}

export function compareWith(decoder: Page): IsSameScreen {
  return async (before, after) => {
    if (before.equals(after)) return true
    const [decodedBefore, decodedAfter] = await decoder.evaluate(decodeInPage, [before.toString('base64'), after.toString('base64')])
    if (!decodedAfter) throw new UndecodableImageError('the browser could not decode the new screenshot')
    return (
      decodedBefore?.width === decodedAfter.width &&
      hasSamePixels(Buffer.from(decodedBefore.pixels, 'base64'), Buffer.from(decodedAfter.pixels, 'base64'))
    )
  }
}
