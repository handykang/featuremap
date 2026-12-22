import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { loadBundle, resolveAssetPath, toPayload } from '../bundle.js'
import { requirePath, UsageError, type CliIo } from '../io.js'
import { resolveViewerDir } from '../viewer-dir.js'

export const STATIC_ASSET_DIR = 'featuremap-assets'
export const STATIC_BUNDLE_FILE = 'featuremap-bundle.json'
const DEFAULT_OUT = 'featuremap-dist'

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

export function normalizeBase(raw: string | undefined): string | null {
  if (raw === undefined) return null
  const trimmed = raw.trim()
  if (trimmed === '' || trimmed === '/' || trimmed === './') return null
  return `/${trimmed.replace(/^\/+|\/+$/g, '')}/`
}

export function renderIndexHtml(template: string, options: { title: string; base: string | null }): string {
  let html = template.replace(/<title>[\s\S]*?<\/title>/, `<title>${escapeHtml(options.title)}</title>`)
  if (options.base) html = html.replace('<head>', `<head>\n    <base href="${escapeHtml(options.base)}" />`)
  return html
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

export async function buildCommand(args: string[], io: CliIo): Promise<number> {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      out: { type: 'string', short: 'o', default: DEFAULT_OUT },
      base: { type: 'string' },
      title: { type: 'string' },
      json: { type: 'boolean', default: false },
    },
  })
  const target = requirePath(positionals, 'build')
  const out = path.resolve(io.cwd, values.out)
  const base = normalizeBase(values.base)

  const bundle = await loadBundle(path.resolve(io.cwd, target))
  const viewerDir = await resolveViewerDir()
  await prepareOutDir(out, bundle.root)

  await cp(viewerDir, out, { recursive: true })
  const title = values.title ?? bundle.document.meta.name
  const template = await readFile(path.join(viewerDir, 'index.html'), 'utf8')
  await writeFile(path.join(out, 'index.html'), renderIndexHtml(template, { title, base }))

  for (const asset of bundle.assets) {
    const source = resolveAssetPath(bundle.root, asset)
    if (!source) continue
    const destination = path.join(out, STATIC_ASSET_DIR, asset)
    await mkdir(path.dirname(destination), { recursive: true })
    await cp(source, destination)
  }
  const payload = toPayload(bundle, `${STATIC_ASSET_DIR}/`, title)
  await writeFile(path.join(out, STATIC_BUNDLE_FILE), `${JSON.stringify(payload)}\n`)
  await writeFile(path.join(out, '.nojekyll'), '')

  const summary = {
    out,
    base: base ?? './',
    flows: bundle.document.flows.length,
    versions: bundle.document.versions.length,
    assets: bundle.assets.length,
    missingAssets: bundle.missingAssets,
  }
  if (values.json) {
    io.stdout(`${JSON.stringify({ built: true, ...summary }, null, 2)}\n`)
  } else {
    for (const missing of bundle.missingAssets) io.stderr(`! missing image: ${missing}\n`)
    io.stdout(
      `✓ built ${bundle.document.meta.name} -> ${path.relative(io.cwd, out) || '.'} (${summary.flows} flows, ${summary.versions} versions, ${summary.assets} images)\n`,
    )
  }
  return 0
}

