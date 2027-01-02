import { readFile } from 'node:fs/promises'
import http from 'node:http'
import path from 'node:path'
import { gzipSync } from 'node:zlib'

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.png': 'image/png', '.mp4': 'video/mp4', '.webm': 'video/webm' }
const COMPRESSED = new Set(['.html', '.js', '.css', '.json', '.svg'])

export async function serveFolder(root) {
  const files = new Map()
  const load = async (name) => {
    const extension = path.extname(name)
    const body = await readFile(path.join(root, name))
    return { extension, body: COMPRESSED.has(extension) ? gzipSync(body) : body }
  }
  const server = http.createServer(async ({ url }, response) => {
    const { pathname } = new URL(url, 'http://localhost')
    const name = decodeURIComponent(pathname.endsWith('/') ? `${pathname}index.html` : pathname)
    try {
      if (!files.has(name)) files.set(name, await load(name))
      const { extension, body } = files.get(name)
      response.writeHead(200, {
        'content-type': TYPES[extension] ?? 'application/octet-stream',
        'content-length': body.length,
        ...(COMPRESSED.has(extension) ? { 'content-encoding': 'gzip' } : {}),
      })
      response.end(body)
    } catch {
      response.writeHead(404).end()
    }
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  return { url: `http://127.0.0.1:${server.address().port}/`, close: () => server.close() }
}
