import { createHash } from 'node:crypto'
import { mkdir, open, readFile, stat, writeFile } from 'node:fs/promises'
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

interface EmbeddedFile {
  id: string
  type: string
  source: string
}

interface EmbeddedFiles {
  unique: EmbeddedFile[]
  idByReference: Record<string, string>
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

async function embedFiles({ document, root, assets }: LoadedBundle): Promise<EmbeddedFiles> {
  const existing = new Set(assets)
  const byHash = new Map<string, EmbeddedFile>()
  const idByReference: Record<string, string> = {}
  for (const reference of collectAssetReferences(document)) {
    const source = existing.has(assetName(reference)) ? resolveAssetPath(root, reference) : null
    if (!source) continue
    const type = MEDIA_TYPES[path.extname(source).toLowerCase()] ?? 'application/octet-stream'
    const hash = createHash('sha256').update(type).update(await readFile(source)).digest('hex')
    const file = byHash.get(hash) ?? { id: `featuremap-file-${byHash.size + 1}`, type, source }
    byHash.set(hash, file)
    idByReference[reference] = file.id
  }
  return { unique: [...byHash.values()], idByReference }
}

export async function toDataUrl(file: string): Promise<string> {
  const type = MEDIA_TYPES[path.extname(file).toLowerCase()]
  return `data:${type};base64,${await readFile(file, 'base64')}`
}

async function* renderSingleFile({ template, viewerDir, bundle, renderHead, payload }: SingleFile, { unique, idByReference }: EmbeddedFiles): AsyncGenerator<string> {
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
  for (const { id, type, source } of unique) {
    yield `<script type="text/plain" id="${id}" data-type="${type}">${await readFile(source, 'base64')}</script>\n`
  }
  yield `<script>window.__FEATUREMAP_DATA__ = ${toInlineJson({ ...payload, files: idByReference })}</script>\n`
  yield `<script>${toInlineScript(code!)}</script>\n`
  yield page.slice(end)
}

export async function writeSingleFile(out: string, content: SingleFile): Promise<number> {
  const files = await embedFiles(content.bundle)
  await mkdir(path.dirname(out), { recursive: true })
  await writeFile(out, renderSingleFile(content, files))
  return (await stat(out)).size
}

