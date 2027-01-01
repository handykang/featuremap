import { copyFile, cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { listMapLanguages, type HiddenField, type ShownChecks } from '@featuremap/schema'
import { listOnlineReferences, loadBundle, resolveAssetPath, toPayload, type LoadedBundle } from '../bundle.js'
import { CHECKS_OPTIONS, loadShownChecks, parseViewerChecksOptions } from '../checks.js'
import { nameAssetsByContent } from '../content-names.js'
import { renderIndexHtml, toReaderPage } from '../index-html.js'
import { requirePath, UsageError, type CliIo } from '../io.js'
import { logoName, parseReaderOptions, READER_FLAGS, toReaderPayload, type ReaderOptions } from '../reader-options.js'
import { assertSingleFileTarget, toDataUrl, writeSingleFile } from '../single-file.js'
import { resolveSingleFileViewerDir, resolveViewerDir } from '../viewer-dir.js'

export const STATIC_ASSET_DIR = 'featuremap-assets'
export const STATIC_BUNDLE_FILE = 'featuremap-bundle.json'
const CODE_HIGHLIGHT_DIR = 'assets/highlight'
const DEFAULT_OUT = 'featuremap-dist'
const DEFAULT_SINGLE_FILE_OUT = 'featuremap.html'
const HTTP_URL = /^https?:\/\//i
const MEGABYTE = 1_000_000
const HEAVY_SINGLE_FILE_BYTES = 100 * MEGABYTE

export function normalizeBase(raw: string | undefined): string | null {
  if (raw === undefined) return null
  const trimmed = raw.trim()
  if (trimmed === '' || trimmed === '/' || trimmed === './') return null
  return `/${trimmed.replace(/^\/+|\/+$/g, '')}/`
}

async function prepareOutDir(out: string, sourceRoot: string): Promise<void> {
  const relative = path.relative(out, sourceRoot)
  if (relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative))) {
    throw new UsageError(`featuremap build: --out "${out}" would overwrite the source directory`)
  }
  let entries: string[] = []
  try {
    entries = await readdir(out)
  } catch {
    await mkdir(out, { recursive: true })
    return
  }
  if (entries.length > 0 && !entries.includes(STATIC_BUNDLE_FILE)) {
    throw new UsageError(`featuremap build: --out "${out}" is not empty and is not a previous featuremap build`)
  }
  const earlier = entries.filter((entry) => entry !== STATIC_BUNDLE_FILE)
  await Promise.all(earlier.map((entry) => rm(path.join(out, entry), { recursive: true, force: true })))
}

function describeHiddenField({ field, cards }: HiddenField): string {
  return `${field} (${cards} card${cards === 1 ? '' : 's'})`
}

function describeUnconfirmedImages({ hiddenFields, unconfirmedImages: { rejected, unverified } }: LoadedBundle): string[] {
  const recordsShots = hiddenFields.some(({ field }) => field === 'views.shot')
  const parts = [...(rejected > 0 ? [`${rejected} rejected`] : []), ...(unverified > 0 ? [`${unverified} not verified`] : [])]
  return recordsShots && parts.length > 0 ? [`screenshots on the reader page to check: ${parts.join(', ')}`] : []
}

function describeAccent(reader: ReaderOptions | undefined): string[] {
  if (!reader?.accent) return []
  const { color, light, dark } = reader.accent
  return Object.entries({ light, dark })
    .filter(([theme, { line }]) => (reader.theme === 'system' || reader.theme === theme) && line !== color)
    .map(([theme, { line }]) => `--accent ${color} is hard to see on the ${theme} background, so lines and focus rings use ${line}`)
}

interface Site {
  bundle: LoadedBundle
  title: string
  base: string | null
  reader: ReaderOptions | undefined
  checks: ShownChecks | undefined
}

async function buildFolder(out: string, { bundle: loaded, title, base, reader, checks }: Site): Promise<void> {
  const { bundle, publishedNames } = reader ? await nameAssetsByContent(loaded) : { bundle: loaded, publishedNames: null }
  const viewerDir = await resolveViewerDir()
  await prepareOutDir(out, bundle.root)
  const payload = toPayload(bundle, `${STATIC_ASSET_DIR}/`, {
    title,
    ...(reader ? { reader: toReaderPayload(reader, './') } : { checks }),
  })
  await writeFile(path.join(out, STATIC_BUNDLE_FILE), `${JSON.stringify(payload)}\n`)

  const highlightDir = path.join(viewerDir, CODE_HIGHLIGHT_DIR)
  await cp(viewerDir, out, { recursive: true, filter: (source) => !reader || source !== highlightDir })
  const template = await readFile(path.join(viewerDir, 'index.html'), 'utf8')
  await writeFile(path.join(out, 'index.html'), renderIndexHtml(template, { title, base, lang: bundle.document.meta.lang, reader: reader && toReaderPage(reader, './', bundle.document) }))

  const sourceByDestination = new Map<string, string>()
  for (const asset of bundle.assets) {
    const source = resolveAssetPath(bundle.root, asset)
    if (source) sourceByDestination.set(path.join(out, STATIC_ASSET_DIR, publishedNames?.get(asset) ?? asset), source)
  }
  const folders = new Set([...sourceByDestination.keys()].map((destination) => path.dirname(destination)))
  await Promise.all([...folders].map((folder) => mkdir(folder, { recursive: true })))
  await Promise.all([...sourceByDestination].map(([destination, source]) => copyFile(source, destination)))
  if (reader?.logoFile) await cp(reader.logoFile, path.join(out, logoName(reader.logoFile)))
  await writeFile(path.join(out, '.nojekyll'), '')
}

async function buildSingleFile(out: string, { bundle, title, reader, checks }: Site): Promise<number> {
  const { document } = bundle
  const template = await readFile(path.join(await resolveViewerDir(), 'index.html'), 'utf8')
  const viewerDir = await resolveSingleFileViewerDir(reader ? 'reader' : 'developer')
  const page = reader && toReaderPage(reader, '', document)
  const icon = page?.icon && reader?.logoFile ? { ...page.icon, href: await toDataUrl(reader.logoFile) } : undefined
  return writeSingleFile(out, {
    template,
    viewerDir,
    bundle,
    payload: toPayload(bundle, '', { title, ...(reader ? { reader: toReaderPayload({ ...reader, logoFile: undefined }, '') } : { checks }) }),
    renderHead: (html) => renderIndexHtml(html, { title, lang: document.meta.lang, reader: page && { ...page, icon } }),
  })
}

function assertWorksInSingleFile(base: string | undefined, reader: ReaderOptions | undefined): void {
  if (base !== undefined) throw new UsageError('featuremap build: --base does not work with --single-file, which needs no address')
  const link = [reader?.home, reader?.button?.href].find((href) => href !== undefined && !HTTP_URL.test(href))
  if (link !== undefined) {
    throw new UsageError(`featuremap build: with --single-file, --home and --button need a full address such as https://example.com (got "${link}")`)
  }
}

function describeSize(bytes: number): string {
  return `${(bytes / MEGABYTE).toFixed(1)} MB`
}

function describeLeftOut({ leftOut: { storylines, replays } }: LoadedBundle): string[] {
  const parts = [
    ...(storylines.length > 0 ? [`storylines ${storylines.join(', ')}`] : []),
    ...(replays.length > 0 ? [`replays ${replays.join(', ')}`] : []),
  ]
  return parts.length > 0 ? [`left out, because they also pass through other flows: ${parts.join('; ')}`] : []
}

function describeReusedFlows({ includedFlows, leftOut: { uses } }: LoadedBundle): string[] {
  return [
    ...(includedFlows.length > 0 ? [`also included, because a chosen flow reuses them: ${includedFlows.map(({ id, title }) => `${title} (${id})`).join(', ')}`] : []),
    ...(uses.length > 0 ? [`left out, because only an included flow reuses them: ${uses.join(', ')}; add them with --flow <id>`] : []),
  ]
}

function describeSelection(isSelected: boolean, { document: { versions } }: LoadedBundle): string[] {
  const hasNotes = versions.some(({ title, summary }) => title || summary)
  return isSelected && hasNotes ? ['the titles and summaries of the versions are kept and may mention other flows'] : []
}

function describeSingleFile(bytes: number, isReader: boolean, hasFlows: boolean): string[] {
  return [
    ...(isReader ? [] : ['the file contains internal details such as code paths and conditions; add --reader before you give it to people outside the team']),
    ...(bytes > HEAVY_SINGLE_FILE_BYTES
      ? [`! ${describeSize(bytes)} is slow to open, above all on a phone; ${hasFlows ? 'choose fewer flows' : 'choose the flows to export'} with --flow <id>`]
      : []),
  ]
}

function describeSelectionResult({ includedFlows, leftOut: { uses, ...journeys } }: LoadedBundle) {
  return {
    ...(includedFlows.length > 0 ? { includedFlows } : {}),
    leftOut: { ...journeys, ...(uses.length > 0 ? { uses } : {}) },
  }
}

export async function buildCommand(args: string[], io: CliIo): Promise<number> {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      out: { type: 'string', short: 'o' },
      'single-file': { type: 'boolean', default: false },
      flow: { type: 'string', multiple: true, default: [] },
      base: { type: 'string' },
      title: { type: 'string' },
      json: { type: 'boolean', default: false },
      ...CHECKS_OPTIONS,
      ...READER_FLAGS,
    },
  })
  const target = requirePath(positionals, 'build')
  const isSingleFile = values['single-file']
  const isSelected = values.flow.length > 0
  const out = path.resolve(io.cwd, values.out ?? (isSingleFile ? DEFAULT_SINGLE_FILE_OUT : DEFAULT_OUT))
  const base = normalizeBase(values.base)
  const reader = await parseReaderOptions(values, io)
  if (isSingleFile) assertWorksInSingleFile(values.base, reader)

  const checksRequest = await parseViewerChecksOptions(values, target, { command: 'build', cwd: io.cwd })
  const bundle = await loadBundle(path.resolve(io.cwd, target), { isReader: reader !== undefined, flows: values.flow })
  const checks = await loadShownChecks(checksRequest, bundle.wholeDocument, io.stderr, isSelected ? bundle.document : undefined)
  const site: Site = { bundle, title: values.title ?? bundle.document.meta.name, base, reader, checks }
  if (isSingleFile) await assertSingleFileTarget(out)
  const bytes = isSingleFile ? await buildSingleFile(out, site) : await buildFolder(out, site)

  const languages = listMapLanguages(bundle.document)
  const summary = {
    out,
    ...(isSingleFile ? { bytes } : { base: base ?? './' }),
    flows: bundle.document.flows.length,
    versions: bundle.document.versions.length,
    assets: bundle.assets.length,
    ...(languages.length > 1 ? { languages } : {}),
    missingAssets: bundle.missingAssets,
    ...(isSingleFile ? { onlineAssets: listOnlineReferences(bundle.document) } : {}),
    ...(isSelected ? describeSelectionResult(bundle) : {}),
    ...(reader ? { hiddenFields: bundle.hiddenFields, unconfirmedImages: bundle.unconfirmedImages } : {}),
  }
  if (values.json) {
    io.stdout(`${JSON.stringify({ built: true, ...summary }, null, 2)}\n`)
    return 0
  }
  for (const missing of bundle.missingAssets) io.stderr(`! missing file: ${missing}\n`)
  for (const online of summary.onlineAssets ?? []) io.stderr(`! needs the internet: ${online}\n`)
  io.stdout(
    `✓ built ${bundle.document.meta.name} -> ${path.relative(io.cwd, out) || '.'} (${bytes === undefined ? '' : `${describeSize(bytes)}, `}${summary.flows} flows, ${summary.versions} versions, ${summary.assets} files)\n`,
  )
  if (bundle.hiddenFields.length > 0) io.stdout(`  not on the reader page: ${bundle.hiddenFields.map(describeHiddenField).join(', ')}\n`)
  const notes = [
    ...(languages.length > 1 ? [`languages: ${languages.join(', ')}`] : []),
    ...describeUnconfirmedImages(bundle),
    ...describeAccent(reader),
    ...describeReusedFlows(bundle),
    ...describeLeftOut(bundle),
    ...describeSelection(isSelected, bundle),
    ...(bytes === undefined ? [] : describeSingleFile(bytes, reader !== undefined, isSelected)),
  ]
  for (const note of notes) io.stdout(`  ${note}\n`)
  return 0
}
