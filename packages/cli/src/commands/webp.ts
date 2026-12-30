import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { loadFeatureMap, resolveTarget } from '@featuremap/schema'
import { openBrowserFor, type OpenCaptureBrowser } from '../capture/browser.js'
import { loadCaptureConfig } from '../capture/config.js'
import { withMapLock } from '../capture/map-lock.js'
import { openRepository } from '../git/repository.js'
import { applyConversions, planConversions, type Conversion, type ConversionPlan, type ConvertedImage } from '../images/convert.js'
import { openMapFiles } from '../images/map-images.js'
import { deleteUnused, describeReplaced, readReplaced, writeReplaced, type DeletedFiles } from '../images/replaced-files.js'
import { requirePath, type CliIo } from '../io.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const MEGABYTE = 1_000_000

function describeSize(bytes: number): string {
  return bytes >= MEGABYTE ? `${(bytes / MEGABYTE).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1000))} KB`
}

function describeSaving(before: number, after: number): string {
  return `${describeSize(before)} → ${describeSize(after)}, ${Math.round((1 - after / before) * 100)}% smaller`
}

function total(conversions: readonly ConvertedImage[], side: 'before' | 'after'): number {
  return conversions.reduce((sum, conversion) => sum + conversion[side], 0)
}

function describePlan({ conversions, alreadySmall, kept }: ConversionPlan, isDryRun: boolean): string {
  const lines = [
    ...conversions.map(
      ({ image, to, before, after, places }) => `✓ ${image} → ${to}: ${describeSaving(before, after)}, ${places} place${places === 1 ? '' : 's'}`,
    ),
    ...kept.map(({ image, reason }) => `- ${image}: left as it is, ${reason}`),
    ...(alreadySmall.length > 0 ? [`= ${alreadySmall.length} already compressed WebP`] : []),
    conversions.length === 0
      ? 'nothing to convert'
      : `${conversions.length} ${isDryRun ? 'would be converted' : 'converted'}: ${describeSaving(total(conversions, 'before'), total(conversions, 'after'))}`,
  ]
  return `${lines.join('\n')}\n`
}

function describeFiles({ deleted, kept }: DeletedFiles): string {
  return [
    ...(deleted.length > 0 ? [`deleted ${deleted.length} replaced file${deleted.length === 1 ? '' : 's'}: ${deleted.join(', ')}\n`] : []),
    ...kept.map(({ image, reason }) => `kept ${image}: ${reason}\n`),
  ].join('')
}

function toResult({ image, to, before, after, places }: Conversion): ConvertedImage {
  return { image, to, before, after, places }
}

export async function webpCommand(args: string[], io: CliIo, openBrowser: OpenCaptureBrowser = openBrowserFor('webp')): Promise<number> {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      'dry-run': { type: 'boolean', default: false },
      lossless: { type: 'boolean', default: false },
      'delete-originals': { type: 'boolean', default: false },
      config: { type: 'string' },
      json: { type: 'boolean', default: false },
    },
  })
  const target = path.resolve(io.cwd, requirePath(positionals, 'webp'))
  const isDryRun = values['dry-run']
  await loadFeatureMap(target)
  const map = await resolveTarget(target)
  const repository = values['delete-originals'] ? await openRepository(map.root, 'webp --delete-originals') : undefined
  const { launchOptions } = await loadCaptureConfig(map.root, values.config && path.resolve(io.cwd, values.config), 'webp')

  const convert = async (): Promise<{ plan: ConversionPlan; files: DeletedFiles }> => {
    const document = await loadFeatureMap(target)
    const mapFiles = await openMapFiles(map)
    const browser = await openBrowser({ searchFrom: [map.root, io.cwd, here], launchOptions })
    try {
      const plan = await planConversions(map, document, mapFiles, browser, values.lossless ? 'webp-lossless' : 'webp')
      if (isDryRun) return { plan, files: { deleted: [], kept: [] } }
      const { conversions } = plan
      const replaced = [...(await readReplaced(map)), ...(await Promise.all(conversions.map(({ image }) => describeReplaced(map.root, image))))]
      if (conversions.length > 0) {
        await writeReplaced(map, replaced)
        await applyConversions(map, document, mapFiles, conversions, browser)
      }
      const files = repository ? await deleteUnused(map, await loadFeatureMap(target), repository, replaced) : { deleted: [], kept: [] }
      return { plan, files }
    } finally {
      await browser.close()
    }
  }
  const { plan, files } = await (isDryRun ? convert() : withMapLock(map.entry, convert))

  if (values.json) {
    const { conversions, alreadySmall, kept } = plan
    const summary = { dryRun: isDryRun, before: total(conversions, 'before'), after: total(conversions, 'after') }
    io.stdout(`${JSON.stringify({ ...summary, converted: conversions.map(toResult), alreadySmall, kept, originals: files }, null, 2)}\n`)
    return 0
  }
  io.stdout(describePlan(plan, isDryRun) + describeFiles(files))
  if (plan.conversions.length > 0 && isDryRun) io.stdout('nothing was written. Run it again without --dry-run\n')
  if (plan.conversions.length > 0 && !isDryRun && !repository) {
    io.stdout('the replaced files are still there. When the new images look right, webp --delete-originals deletes the ones that nothing else uses\n')
  }
  return 0
}
