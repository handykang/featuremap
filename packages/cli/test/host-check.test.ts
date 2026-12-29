import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { startDevServer, type DevServer } from '../src/dev-server.js'
import { createHostCheck } from '../src/host-check.js'

const target = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../examples/photosorter')
const PATHS = ['/', '/index.html', '/__featuremap/data.json', '/__featuremap/events', '/__featuremap/assets/shots/landing-v1.1.webp']

let server: DevServer | undefined
afterEach(async () => {
  await server?.close()
  server = undefined
})

async function start(host: string): Promise<DevServer> {
  server = await startDevServer({ target, port: 0, portExplicit: true, host })
  return server
}

interface Answer {
  status: number
  type: string
  body: string
}

function ask(port: number, pathname: string, host: string | undefined, { address = '127.0.0.1', method = 'GET' } = {}): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const request = http.request(
      { host: address, port, path: pathname, method, agent: false, setHost: false, headers: host === undefined ? {} : { host } },
      (response) => {
        const answer = { status: response.statusCode ?? 0, type: response.headers['content-type'] ?? '', body: '' }
        if (answer.status === 200) {
          response.destroy()
          resolve(answer)
          return
        }
        response.setEncoding('utf8')
        response.on('data', (chunk: string) => (answer.body += chunk))
        response.on('end', () => resolve(answer))
      },
    )
    request.on('error', reject)
    request.end()
  })
}

const statuses = (port: number, host: string | undefined) => Promise.all(PATHS.map(async (pathname) => (await ask(port, pathname, host)).status))
const all = (status: number) => PATHS.map(() => status)

describe('the Host header on the default address', () => {
  it.each(['127.0.0.1:PORT', 'localhost:PORT', 'LOCALHOST:PORT', '[::1]:PORT'])('answers %s', async (host) => {
    const { port } = await start('127.0.0.1')
    expect(await statuses(port, host.replace('PORT', String(port)))).toEqual(all(200))
  })

  it.each([
    'evil.example:PORT',
    'evil.example',
    'localhost.evil.example:PORT',
    '127.0.0.1.evil.example:PORT',
    'localhost:PORT@evil.example',
    'evil.example@localhost:PORT',
    'evil.example/localhost:PORT',
    'localhost',
    'localhost:1',
    '127.0.0.1:1',
    'localhost:PORT:PORT',
    'localhost:',
    '192.0.2.10:PORT',
    '[2001:db8::1]:PORT',
    '::1',
    '[::1',
    '',
    undefined,
  ])('refuses %s everywhere', async (host) => {
    const { port } = await start('127.0.0.1')
    expect(await statuses(port, host?.replaceAll('PORT', String(port)))).toEqual(all(403))
  })

  it('says how to open the map and does not repeat the Host', async () => {
    const { port, url } = await start('127.0.0.1')
    const { status, type, body } = await ask(port, '/', `<b>evil.example</b>:${port}`)
    expect({ status, type }).toEqual({ status: 403, type: 'text/plain; charset=utf-8' })
    expect(body).toContain(url)
    expect(body).toContain('--host')
    expect(body).not.toContain('evil')
    expect(body).not.toContain('PhotoSorter')
  })

  it.each(['HEAD', 'POST'])('refuses %s as well', async (method) => {
    const { port } = await start('127.0.0.1')
    expect((await ask(port, '/__featuremap/data.json', `evil.example:${port}`, { method })).status).toBe(403)
  })
})

describe('the Host header after --host', () => {
  it.each(['192.0.2.10:PORT', '192.0.2.10:8080', '192.0.2.10', '[2001:db8::1]:PORT', 'localhost:PORT', '127.0.0.1:PORT'])('0.0.0.0 answers %s', async (host) => {
    const { port } = await start('0.0.0.0')
    expect(await statuses(port, host.replace('PORT', String(port)))).toEqual(all(200))
  })

  it.each(['evil.example:PORT', '192.0.2.10.evil.example:PORT', '999.0.2.10:PORT', '192.0.2.10:99999', '[192.0.2.10]:PORT', '', undefined])(
    '0.0.0.0 refuses %s',
    async (host) => {
      const { port } = await start('0.0.0.0')
      expect(await statuses(port, host?.replace('PORT', String(port)))).toEqual(all(403))
    },
  )

  it.each([
    { address: '192.0.2.10', port: 4173, asked: 'My-Laptop.example:4173', isAllowed: true },
    { address: '192.0.2.10', port: 4173, asked: 'evil.example:4173', isAllowed: false },
    { address: '127.0.1.1', port: 4173, asked: 'my-laptop.example:4173', isAllowed: true },
    { address: '127.0.1.1', port: 4173, asked: 'my-laptop.example:1', isAllowed: false },
    { address: '127.0.1.1', port: 80, asked: 'my-laptop.example', isAllowed: true },
  ])('a name opened on $address:$port gets $asked: $isAllowed', ({ address, port, asked, isAllowed }) => {
    expect(createHostCheck({ host: 'my-laptop.example', address, port })(asked)).toBe(isAllowed)
  })

  it('::1 prints an address that opens', async () => {
    const { url, port } = await start('::1')
    expect(url).toBe(`http://[::1]:${port}`)
    expect((await fetch(`${url}/__featuremap/data.json`)).status).toBe(200)
  })
})
