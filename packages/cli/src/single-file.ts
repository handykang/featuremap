import { createHash } from 'node:crypto'
import { mkdir, open, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { assetName, collectAssetReferences, resolveAssetPath, type BundlePayload, type LoadedBundle } from './bundle.js'
import { UsageError } from './io.js'
import { MEDIA_TYPES } from './media-types.js'

const GENERATOR = '<meta name="generator" content="featuremap --single-file" />'
const HEAD_BYTES = 2048
const HTML_FILE = /\.html?$/i
const VIEWER_LINKS = /\s*<(?:script type="module"[^>]*><\/script|link rel="stylesheet"[^>]*)>/g
const NEEDS_JAVASCRIPT = {
  ko: '이 지도를 보려면 JavaScript 가 필요합니다. 메일이나 메신저의 미리 보기 대신 브라우저에서 파일을 여세요.',
  ja: 'このマップを表示するにはJavaScriptが必要です。メールやチャットのプレビューではなく、ブラウザでファイルを開いてください。',
  en: 'This map needs JavaScript. Open the file in a browser instead of a mail or chat preview.',
}

export interface SingleFile {
  template: string
  viewerDir: string
  bundle: LoadedBundle
  renderHead: (template: string) => string
  payload: BundlePayload
}

export async function assertSingleFileTarget(out: string): Promise<void> {
  if (!HTML_FILE.test(out)) throw new UsageError(`featuremap build: --out "${out}" must end in .html with --single-file`)
  const info = await stat(out).catch(() => null)
  if (!info) return
  if (!info.isFile()) throw new UsageError(`featuremap build: --out "${out}" is a folder; name the file to write, such as map.html`)
  const file = await open(out)
  try {
    const { buffer, bytesRead } = await file.read(Buffer.alloc(HEAD_BYTES), 0, HEAD_BYTES, 0)
    if (!buffer.toString('utf8', 0, bytesRead).includes(GENERATOR)) {
      throw new UsageError(`featuremap build: --out "${out}" exists and is not a map that --single-file made; choose another name`)
    }
  } finally {
    await file.close()
  }
}

export function toInlineScript(code: string): string {
  return code.replace(/<(?=\/script)/gi, '\\x3C').replace(/<(?=!--)/g, '\\x3C')
}

export function toInlineJson(value: unknown): string {
  return JSON.stringify(value).replace(/[<\u2028\u2029]/g, (character) => `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`)
}

function* listEmbeddedFiles({ document, root, assets }: LoadedBundle): Generator<{ reference: string; type: string; source: string }> {
  const existing = new Set(assets)
  for (const reference of collectAssetReferences(document)) {
    const source = existing.has(assetName(reference)) ? resolveAssetPath(root, reference) : null
    if (source) yield { reference, source, type: MEDIA_TYPES[path.extname(source).toLowerCase()] ?? 'application/octet-stream' }
  }
}

export async function toDataUrl(file: string): Promise<string> {
  const type = MEDIA_TYPES[path.extname(file).toLowerCase()]
  return `data:${type};base64,${await readFile(file, 'base64')}`
}

async function* renderSingleFile({ template, viewerDir, bundle, renderHead, payload }: SingleFile): AsyncGenerator<string> {
  const [css, code] = await Promise.all(['viewer.css', 'viewer.js'].map((name) => readFile(path.join(viewerDir, name), 'utf8')))
  const page = renderHead(
    template
      .replace(VIEWER_LINKS, '')
      .replace('<meta charset="UTF-8" />', (charset) => `${charset}\n    ${GENERATOR}`)
      .replace('</head>', () => `  <style>${css}</style>\n  </head>`),
  )
  const end = page.lastIndexOf('</body>')
  yield page.slice(0, end)
  yield `<noscript>${NEEDS_JAVASCRIPT[bundle.document.meta.lang]}</noscript>\n`
  const idByHash = new Map<string, string>()
  const files: Record<string, string> = {}
  for (const { reference, type, source } of listEmbeddedFiles(bundle)) {
    const content = await readFile(source)
    const hash = createHash('sha256').update(type).update(content).digest('hex')
    const known = idByHash.get(hash)
    const id = known ?? `featuremap-file-${idByHash.size + 1}`
    idByHash.set(hash, id)
    files[reference] = id
    if (!known) yield `<script type="text/plain" id="${id}" data-type="${type}">${content.toString('base64')}</script>\n`
  }
  yield `<script>window.__FEATUREMAP_DATA__ = ${toInlineJson({ ...payload, files })}</script>\n`
  yield `<script>${toInlineScript(code!)}</script>\n`
  yield page.slice(end)
}

export async function writeSingleFile(out: string, content: SingleFile): Promise<number> {
  await mkdir(path.dirname(out), { recursive: true })
  const unfinished = `${out}.unfinished`
  try {
    await writeFile(unfinished, renderSingleFile(content))
    await rename(unfinished, out)
  } catch (error) {
    await rm(unfinished, { force: true })
    throw error
  }
  return (await stat(out)).size
}
