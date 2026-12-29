import { createReadStream } from 'node:fs'
import { readFile, readdir, stat } from 'node:fs/promises'
import http from 'node:http'
import { isIPv6, type AddressInfo } from 'node:net'
import path from 'node:path'
import { FeatureMapValidationError, formatIssue, resolveTarget, STORIES_DIR_NAME, type ValidationIssue } from '@featuremap/schema'
import { renderIndexHtml, toReaderPage } from './index-html.js'
import { collectAssetReferences, loadBundle, resolveAssetPath, toPayload, type BundlePayload } from './bundle.js'
import { loadShownChecks, type ChecksRequest } from './checks.js'
import { createHostCheck, describeRefusal } from './host-check.js'
import { logoName, toReaderPayload, type ReaderOptions } from './reader-options.js'
import { createSettledReload } from './settled-reload.js'
import { resolveViewerDir } from './viewer-dir.js'

export const DEV_PREFIX = '/__featuremap'
const ASSET_PREFIX = `${DEV_PREFIX}/assets/`
const MAX_PORT_ATTEMPTS = 20

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.webm': 'video/webm',
  '.mp4': 'video/mp4',
  '.woff2': 'font/woff2',
}

export interface DevServerOptions {
  target: string
  port: number
  portExplicit: boolean
  host: string
  reader?: ReaderOptions
  checks?: ChecksRequest
  pollIntervalMs?: number
  onReload?: (payload: BundlePayload) => void
  onChecksWarning?: (text: string) => void
}

export interface DevServer {
  url: string
  port: number
  close: () => Promise<void>
}

export class PortInUseError extends Error {
  constructor(port: number) {
    super(`port ${port} is already in use. Pass a different --port or stop the other process.`)
    this.name = 'PortInUseError'
  }
}

function toIssues(error: unknown): ValidationIssue[] {
  if (error instanceof FeatureMapValidationError) return error.issues
  return [{ path: '', message: error instanceof Error ? error.message : String(error) }]
}

async function loadPayload({ target, reader, checks }: DevServerOptions, warn: (text: string) => void): Promise<BundlePayload> {
  try {
    const bundle = await loadBundle(target, reader !== undefined)
    return toPayload(
      bundle,
      ASSET_PREFIX,
      reader ? { reader: toReaderPayload(reader, `${DEV_PREFIX}/`) } : { checks: await loadShownChecks(checks, bundle.document, warn) },
    )
  } catch (error) {
    return { ok: false, issues: toIssues(error) }
  }
}

async function watchedFiles(target: string): Promise<string[]> {
  const { kind, root, entry } = await resolveTarget(target).catch(() => ({ kind: 'file' as const, root: target, entry: target }))
  const files = [entry]
  const dirs = kind === 'directory' ? [root, path.join(root, 'flows'), path.join(root, 'versions'), path.join(root, 'replays'), path.join(root, STORIES_DIR_NAME)] : [path.join(root, 'versions')]
  for (const dir of dirs) {
    const names = await readdir(dir).catch(() => [] as string[])
    for (const name of names) if (name.endsWith('.json')) files.push(path.join(dir, name))
  }
  return files
}

async function signature({ target, checks }: DevServerOptions): Promise<string> {
  const parts: string[] = []
  const checksFiles = checks?.files.map((file) => path.resolve(checks.cwd, file)) ?? []
  for (const file of [...(await watchedFiles(target)), ...checksFiles]) {
    const info = await stat(file).catch(() => null)
    parts.push(`${file}:${info ? `${info.mtimeMs}:${info.size}` : 'missing'}`)
  }
  return parts.sort().join('|')
}

function isInside(root: string, candidate: string): boolean {
  const relative = path.relative(root, candidate)
  return relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative)
}

async function sendFile(res: http.ServerResponse, file: string, head: boolean): Promise<void> {
  const info = await stat(file).catch(() => null)
  if (!info || !info.isFile()) {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('not found')
    return
  }
  res.writeHead(200, {
    'content-type': MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream',
    'content-length': info.size,
    'cache-control': 'no-cache',
  })
  if (head) res.end()
  else createReadStream(file).pipe(res)
}

function listen(server: http.Server, port: number, host: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const onError = (error: NodeJS.ErrnoException) => {
      server.off('listening', onListening)
      reject(error.code === 'EADDRINUSE' ? new PortInUseError(port) : error)
    }
    const onListening = () => {
      server.off('error', onError)
      resolve()
    }
    server.once('error', onError)
    server.once('listening', onListening)
    server.listen(port, host)
  })
}

export async function startDevServer(options: DevServerOptions): Promise<DevServer> {
  const viewerDir = await resolveViewerDir()
  const { root } = await resolveTarget(options.target).catch(() => ({ root: path.resolve(options.target) }))
  const indexTemplate = await readFile(path.join(viewerDir, 'index.html'), 'utf8')
  const indexHtml = renderIndexHtml(indexTemplate, { reader: options.reader && toReaderPage(options.reader, `${DEV_PREFIX}/`) }).replace(
    '<head>',
    '<head>\n    <script>window.__FEATUREMAP_DEV__ = true</script>',
  )

  const clients = new Set<http.ServerResponse>()
  let readerFiles: ReadonlySet<string | null> = new Set()
  let lastWarning = ''
  const warnOnce = (text: string) => {
    if (text !== lastWarning) options.onChecksWarning?.(text)
    lastWarning = text
  }
  const load = async () => {
    const payload = await loadPayload(options, warnOnce)
    if (payload.ok) readerFiles = new Set(collectAssetReferences(payload.document).map((file) => resolveAssetPath(root, file)))
    return payload
  }
  const reload = await createSettledReload<BundlePayload>({
    readSignature: () => signature(options),
    load,
    onReload: (payload) => {
      options.onReload?.(payload)
      for (const client of clients) client.write(`event: update\ndata: ${payload.ok ? 'ok' : 'error'}\n\n`)
    },
  })
  const initialPayload = reload.current()
  if (!initialPayload.ok) options.onReload?.(initialPayload)

  let isAllowedHost: ReturnType<typeof createHostCheck> = () => false
  let url = ''
  const server = http.createServer({ requireHostHeader: false }, (req, res) => {
    if (!isAllowedHost(req.headers.host)) {
      res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' }).end(describeRefusal(url))
      return
    }
    void handle(req, res).catch(() => {
      if (!res.headersSent) res.writeHead(500)
      res.end()
    })
  })

  async function latestPayload(): Promise<BundlePayload> {
    const settled = reload.current()
    return options.checks && settled.ok ? loadPayload(options, warnOnce) : settled
  }

  async function handle(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const method = req.method ?? 'GET'
    if (method !== 'GET' && method !== 'HEAD') {
      res.writeHead(405).end()
      return
    }
    const pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname)

    if (pathname === `${DEV_PREFIX}/data.json`) {
      res.writeHead(200, { 'content-type': MIME['.json']!, 'cache-control': 'no-store' })
      res.end(method === 'HEAD' ? undefined : JSON.stringify(await latestPayload()))
      return
    }
    if (pathname === `${DEV_PREFIX}/events`) {
      res.writeHead(200, {
        'content-type': 'text/event-stream',
        'cache-control': 'no-store',
        connection: 'keep-alive',
      })
      res.write('retry: 1000\n\n')
      clients.add(res)
      req.on('close', () => clients.delete(res))
      return
    }
    const logoFile = options.reader?.logoFile
    if (logoFile && pathname === `${DEV_PREFIX}/${logoName(logoFile)}`) {
      await sendFile(res, logoFile, method === 'HEAD')
      return
    }
    if (pathname.startsWith(ASSET_PREFIX)) {
      const absolute = resolveAssetPath(root, pathname.slice(ASSET_PREFIX.length))
      const isPrivate = options.reader !== undefined && !readerFiles.has(absolute)
      if (!absolute || isPrivate) res.writeHead(403).end('forbidden')
      else await sendFile(res, absolute, method === 'HEAD')
      return
    }
    if (pathname === '/' || pathname === '/index.html') {
      res.writeHead(200, { 'content-type': MIME['.html']!, 'cache-control': 'no-store' })
      res.end(method === 'HEAD' ? undefined : indexHtml)
      return
    }
    const file = path.join(viewerDir, pathname)
    if (!isInside(viewerDir, file)) res.writeHead(403).end('forbidden')
    else await sendFile(res, file, method === 'HEAD')
  }

  let polling = false
  const timer = setInterval(() => {
    if (polling) return
    polling = true
    void reload.poll().finally(() => {
      polling = false
    })
  }, options.pollIntervalMs ?? 200)
  const heartbeat = setInterval(() => {
    for (const client of clients) client.write(': ping\n\n')
  }, 15_000)

  let port = options.port
  const attempts = options.portExplicit ? 1 : MAX_PORT_ATTEMPTS
  for (let attempt = 0; ; attempt++) {
    try {
      await listen(server, port, options.host)
      break
    } catch (error) {
      if (error instanceof PortInUseError && attempt + 1 < attempts) {
        port += 1
        continue
      }
      clearInterval(timer)
      clearInterval(heartbeat)
      throw error
    }
  }

  const { address, port: openedPort } = server.address() as AddressInfo
  url = `http://${isIPv6(options.host) ? `[${options.host}]` : options.host}:${openedPort}`
  isAllowedHost = createHostCheck({ host: options.host, address, port: openedPort })
  return {
    url,
    port: openedPort,
    close: () =>
      new Promise<void>((resolve) => {
        clearInterval(timer)
        clearInterval(heartbeat)
        for (const client of clients) client.end()
        clients.clear()
        server.close(() => resolve())
        server.closeAllConnections()
      }),
  }
}

export function describePayload(payload: BundlePayload): string {
  if (payload.ok) return `✓ reloaded: ${payload.document.meta.name}`
  return [`✗ ${payload.issues.length} issue${payload.issues.length === 1 ? '' : 's'} found (viewer keeps the last valid version)`, ...payload.issues.map((issue) => `  - ${formatIssue(issue)}`)].join('\n')
}
