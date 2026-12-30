import { mkdir, mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { run } from '../src/cli.js'
import { startDevServer } from '../src/dev-server.js'
import { makeIo } from './git-workspace.js'

const HIDDEN = 'hidden-marker'
const OTHER = 'other-flow-marker'
const picture = (name: string) => `<svg xmlns="http://www.w3.org/2000/svg"><title>${name}</title></svg>`
const flow = (id: string, cards: string[]) => ({
  id,
  title: id,
  group: `group-${id}`,
  cards: cards.map((card) => ({
    id: card,
    title: card,
    note: 'note',
    keywords: ['word'],
    conditions: { what: 'what', why: 'why', how: 'how', ifBlocked: 'blocked' },
    agent: { codeRefs: ['src/a.ts'] },
    views: { web: { image: `shots/${card}.svg`, note: 'note', text: 'text' }, design: { image: `shots/${card}-design.svg` } },
  })),
  edges: [],
})
const translated = (card: string, marker: string) => ({
  title: `${marker} 제목`,
  note: `${HIDDEN} 메모`,
  keywords: [`${HIDDEN} 단어`],
  conditions: { what: `${marker} 무엇`, why: `${HIDDEN} 왜`, how: `${HIDDEN} 어떻게`, ifBlocked: `${HIDDEN} 막히면` },
  views: { web: { image: `shots/ko/${card}.svg`, note: `${HIDDEN} 화면 메모`, text: `${HIDDEN} 화면 글` }, design: { image: `shots/ko/${card}-${HIDDEN}.svg` } },
})

let folder: string

beforeEach(async () => {
  folder = await mkdtemp(path.join(os.tmpdir(), 'featuremap-translated-'))
  const write = async (file: string, content: string | object) => {
    await mkdir(path.dirname(path.join(folder, file)), { recursive: true })
    await writeFile(path.join(folder, file), typeof content === 'string' ? content : JSON.stringify(content))
  }
  await write('featuremap.config.json', {
    schemaVersion: '1.0',
    meta: { name: 'Shop', frame: 'desktop', currentVersion: '1', columns: [{ key: 'web', label: 'Web', short: 'WB', kind: 'web' }, { key: 'design', label: 'Design', kind: 'figma' }], audiences: { boss: { label: 'Boss' } } },
    versions: [{ version: '1', title: 'First' }],
  })
  await write('flows/pay.json', flow('pay', ['cart', 'done']))
  await write('flows/admin.json', flow('admin', ['orders']))
  await write('locales/ko/map.json', {
    meta: { name: '가게', columns: { web: { label: '웹', short: `${HIDDEN} 웹` }, design: { label: `${HIDDEN} 시안` } }, audiences: { boss: { label: `${HIDDEN} 사장` } } },
    groups: { 'group-pay': '결제', 'group-admin': `${OTHER} 관리` },
    versions: { '1': { title: `${HIDDEN} 첫 버전` } },
  })
  await write('locales/ko/pay.json', { cards: { cart: translated('cart', '장바구니'), done: translated('done', '완료') }, source: { 'cards.cart.conditions.why': { text: `${HIDDEN} original`, fingerprint: 'a'.repeat(12) } } })
  await write('locales/ko/admin.json', { flows: { admin: { title: `${OTHER} 흐름` } }, cards: { orders: translated('orders', OTHER) } })
  await write('locales/ja/pay.json', { cards: { cart: { title: 'カート', views: { web: { image: 'shots/ja/cart.svg' } } } } })
  for (const card of ['cart', 'done', 'orders']) {
    await write(`shots/${card}.svg`, picture(card))
    await write(`shots/${card}-design.svg`, picture(`${card}-design`))
    await write(`shots/ko/${card}.svg`, picture(`${card === 'orders' ? OTHER : 'ko'}-${card}`))
    await write(`shots/ko/${card}-${HIDDEN}.svg`, picture(HIDDEN))
  }
  await write('shots/ja/cart.svg', picture('ko-cart'))
})

async function build(...options: string[]) {
  const { output, io } = makeIo(folder)
  const code = await run(['build', '.', ...options], io)
  return { code, ...output }
}

async function readEverything(out: string): Promise<string> {
  const entries = await readdir(path.join(folder, out), { recursive: true, withFileTypes: true })
  const files = entries.filter((entry) => entry.isFile() && !entry.parentPath.includes(path.join(out, 'assets')))
  const contents = await Promise.all(files.map((entry) => readFile(path.join(entry.parentPath, entry.name), 'utf8')))
  return [...files.map(({ name }) => name), ...contents].join('\n')
}

const decodeEmbedded = (html: string) => [html, ...[...html.matchAll(/data-type="[^"]+">([^<]*)</g)].map(([, text]) => Buffer.from(text!, 'base64').toString())].join('\n')

describe('a translated map in a build', () => {
  it('has the translations and the pictures of every language', async () => {
    const { code, stdout } = await build('--out', 'site')

    const everything = await readEverything('site')
    expect(code).toBe(0)
    expect(stdout).toContain('languages: en, ko, ja')
    for (const expected of ['장바구니 제목', 'カート', 'ko-cart', `${HIDDEN} 왜`]) expect(everything).toContain(expected)
    expect(everything).not.toContain(`${HIDDEN} original`)
  })

  it('leaks no translation or picture that a reader does not see', async () => {
    await build('--out', 'site', '--reader')
    await build('--single-file', '--out', 'map.html', '--reader')

    const everything = [await readEverything('site'), decodeEmbedded(await readFile(path.join(folder, 'map.html'), 'utf8'))]
    for (const content of everything) {
      expect(content).toContain('장바구니 무엇')
      expect(content).toContain('ko-cart')
      expect(content).not.toContain(HIDDEN)
    }
  })

  it('has nothing of a flow that was not chosen', async () => {
    await build('--out', 'site', '--flow', 'pay')
    await build('--single-file', '--out', 'map.html', '--flow', 'pay')

    const everything = [await readEverything('site'), decodeEmbedded(await readFile(path.join(folder, 'map.html'), 'utf8'))]
    for (const content of everything) {
      expect(content).toContain('장바구니 제목')
      expect(content).not.toContain(OTHER)
    }
  })

  it('embeds a picture that two languages share once', async () => {
    await build('--single-file', '--out', 'map.html')

    const html = await readFile(path.join(folder, 'map.html'), 'utf8')
    const { files } = JSON.parse(/<script>window\.__FEATUREMAP_DATA__ = (.*)<\/script>/.exec(html)![1]!) as { files: Record<string, string> }
    expect(files['shots/ja/cart.svg']).toBe(files['shots/ko/cart.svg'])
    expect(decodeEmbedded(html).split('<title>ko-cart</title>')).toHaveLength(2)
  })

  it('names a picture of a language that is missing', async () => {
    await writeFile(path.join(folder, 'locales/ja/pay.json'), JSON.stringify({ cards: { cart: { views: { web: { image: 'shots/ja/gone.svg' } } } } }))

    expect((await build('--out', 'site')).stderr).toContain('missing file: shots/ja/gone.svg')
  })
})

describe('dev with translations', () => {
  it('shows a translation as soon as it is saved, also in a new language folder', async () => {
    const reloads: boolean[] = []
    const server = await startDevServer({ target: folder, port: 0, portExplicit: true, host: '127.0.0.1', pollIntervalMs: 20, onReload: ({ ok }) => reloads.push(ok) })
    try {
      const read = async () => (await fetch(`${server.url}/__featuremap/data.json`)).text()
      expect(await read()).toContain('カート')

      await writeFile(path.join(folder, 'locales/ja/pay.json'), JSON.stringify({ cards: { cart: { title: '買い物かご' } } }))

      await expect.poll(read, { timeout: 5000 }).toContain('買い物かご')
      expect(reloads).toEqual([true])
    } finally {
      await server.close()
    }
  })
})
