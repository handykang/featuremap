import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { parseArgs } from 'node:util'
import type { HiddenField } from '@featuremap/schema'
import { loadBundle, resolveAssetPath, toPayload, type LoadedBundle } from '../bundle.js'
import { CHECKS_OPTIONS, loadShownChecks, parseViewerChecksOptions } from '../checks.js'
import { nameAssetsByContent } from '../content-names.js'
import { renderIndexHtml, toReaderPage } from '../index-html.js'
import { requirePath, UsageError, type CliIo } from '../io.js'
import { logoName, parseReaderOptions, READER_FLAGS, toReaderPayload, type ReaderOptions } from '../reader-options.js'
import { resolveViewerDir } from '../viewer-dir.js'

export const STATIC_ASSET_DIR = 'featuremap-assets'
export const STATIC_BUNDLE_FILE = 'featuremap-bundle.json'
const CODE_HIGHLIGHT_DIR = 'assets/highlight'
const DEFAULT_OUT = 'featuremap-dist'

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
  await rm(out, { recursive: true, force: true })
  await mkdir(out, { recursive: true })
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

export async function buildCommand(args: string[], io: CliIo): Promise<number> {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      out: { type: 'string', short: 'o', default: DEFAULT_OUT },
      base: { type: 'string' },
      title: { type: 'string' },
      json: { type: 'boolean', default: false },
      ...CHECKS_OPTIONS,
      ...READER_FLAGS,
    },
  })
  const target = requirePath(positionals, 'build')
  const out = path.resolve(io.cwd, values.out)
  const base = normalizeBase(values.base)
  const reader = await parseReaderOptions(values, io)

  const checksRequest = await parseViewerChecksOptions(values, target, { command: 'build', cwd: io.cwd })
  const loaded = await loadBundle(path.resolve(io.cwd, target), reader !== undefined)
  const checks = await loadShownChecks(checksRequest, loaded.document, io.stderr)
  const { bundle, publishedNames } = reader ? await nameAssetsByContent(loaded) : { bundle: loaded, publishedNames: null }
  const viewerDir = await resolveViewerDir()
  await prepareOutDir(out, bundle.root)

  const highlightDir = path.join(viewerDir, CODE_HIGHLIGHT_DIR)
  await cp(viewerDir, out, { recursive: true, filter: (source) => !reader || source !== highlightDir })
  const title = values.title ?? bundle.document.meta.name
  const template = await readFile(path.join(viewerDir, 'index.html'), 'utf8')
  await writeFile(path.join(out, 'index.html'), renderIndexHtml(template, { title, base, lang: bundle.document.meta.lang, reader: reader && toReaderPage(reader, './', bundle.document) }))

  for (const asset of bundle.assets) {
    const source = resolveAssetPath(bundle.root, asset)
    if (!source) continue
    const destination = path.join(out, STATIC_ASSET_DIR, publishedNames?.get(asset) ?? asset)
    await mkdir(path.dirname(destination), { recursive: true })
    await cp(source, destination)
  }
  if (reader?.logoFile) await cp(reader.logoFile, path.join(out, logoName(reader.logoFile)))
  const payload = toPayload(bundle, `${STATIC_ASSET_DIR}/`, {
    title,
    ...(reader ? { reader: toReaderPayload(reader, './') } : { checks }),
  })
  await writeFile(path.join(out, STATIC_BUNDLE_FILE), `${JSON.stringify(payload)}\n`)
  await writeFile(path.join(out, '.nojekyll'), '')

  const summary = {
    out,
    base: base ?? './',
    flows: bundle.document.flows.length,
    versions: bundle.document.versions.length,
    assets: bundle.assets.length,
    missingAssets: bundle.missingAssets,
    ...(reader ? { hiddenFields: bundle.hiddenFields, unconfirmedImages: bundle.unconfirmedImages } : {}),
  }
  if (values.json) {
    io.stdout(`${JSON.stringify({ built: true, ...summary }, null, 2)}\n`)
  } else {
    for (const missing of bundle.missingAssets) io.stderr(`! missing file: ${missing}\n`)
    io.stdout(
      `✓ built ${bundle.document.meta.name} -> ${path.relative(io.cwd, out) || '.'} (${summary.flows} flows, ${summary.versions} versions, ${summary.assets} files)\n`,
    )
    if (bundle.hiddenFields.length > 0) io.stdout(`  not on the reader page: ${bundle.hiddenFields.map(describeHiddenField).join(', ')}\n`)
    for (const note of [...describeUnconfirmedImages(bundle), ...describeAccent(reader)]) io.stdout(`  ${note}\n`)
  }
  return 0
}

