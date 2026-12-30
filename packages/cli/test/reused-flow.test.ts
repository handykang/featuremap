import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { listCardLinks, type FeatureMapDocument, type Flow } from '@featuremap/schema'
import { describe, expect, it } from 'vitest'
import type { CaptureBrowser } from '../src/capture/browser.js'
import { run } from '../src/cli.js'
import { captureCommand } from '../src/commands/capture.js'
import { selectFlows } from '../src/flow-selection.js'

const SHOT = '<svg xmlns="http://www.w3.org/2000/svg"><title>one of a kind</title></svg>'

const screen = (id: string, title = id) => ({ id, title, views: { web: { path: `/${id}`, image: `shots/${id}.svg` } } })

const ORDER: Flow = {
  id: 'order',
  title: 'Order',
  cards: [screen('cart'), screen('pay')],
  uses: [{ id: 'join', flow: 'sign-up', subtitle: 'Guests only' }],
  edges: [
    { from: 'cart', to: 'join', label: 'Guest' },
    { from: 'join', to: 'pay', label: 'Joined' },
  ],
}
const SIGN_UP: Flow = {
  id: 'sign-up',
  title: 'Sign up',
  cards: [{ ...screen('terms', 'Terms'), note: 'hidden plan', agent: { codeRefs: ['src/hidden.ts'] } }, screen('welcome')],
  uses: [{ id: 'prove', flow: 'identity', subtitle: 'Adults only' }],
  edges: [
    { from: 'terms', to: 'prove', label: 'Prove age' },
    { from: 'prove', to: 'welcome' },
  ],
}
const IDENTITY: Flow = { id: 'identity', title: 'Identity check', cards: [screen('passport')], edges: [] }

async function makeMap(flows: Flow[] = [ORDER, SIGN_UP, IDENTITY]): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), 'featuremap-reuse-'))
  await mkdir(path.join(root, 'shots'))
  await Promise.all(flows.flatMap(({ cards }) => cards.map(({ id }) => writeFile(path.join(root, `shots/${id}.svg`), SHOT.replace('one of a kind', `shot of ${id}`)))))
  const map = {
    schemaVersion: '1.0',
    meta: { name: 'Shop', lang: 'en', frame: 'desktop', currentVersion: '1.0.0', columns: [{ key: 'web', label: 'Web', kind: 'web' }] },
    flows,
  }
  const file = path.join(root, 'featuremap.json')
  await writeFile(file, JSON.stringify(map))
  return file
}

async function cli(...argv: string[]) {
  let stdout = ''
  let stderr = ''
  const code = await run(argv, { stdout: (text) => (stdout += text), stderr: (text) => (stderr += text), now: () => new Date('2026-12-30T00:00:00Z'), cwd: os.tmpdir() })
  return { code, stdout, stderr }
}

async function buildFlow(...options: string[]) {
  const map = await makeMap()
  const out = path.join(path.dirname(map), 'map.html')
  const result = await cli('build', map, '--single-file', '--flow', 'order', '--out', out, ...options)
  return { ...result, html: await readFile(out, 'utf8') }
}

const countOf = (text: string, part: string) => text.split(part).length - 1

describe('build --flow of a flow that reuses another', () => {
  it('takes the reused flow along and names it', async () => {
    const { stdout, html } = await buildFlow()
    expect(stdout).toContain('also included, because a chosen flow reuses them: Sign up (sign-up)')
    expect(html).toContain('"Terms"')
  })

  it('names, but leaves out, a flow that only the included flow reuses', async () => {
    const { stdout, html } = await buildFlow()
    expect(stdout).toContain('left out, because only an included flow reuses them: identity (prove in sign-up)')
    for (const trace of ['passport', 'Identity check', 'Adults only', 'Prove age']) expect(html).not.toContain(trace)
  })

  it('still enters and leaves the reused flow at the same cards', () => {
    const document: FeatureMapDocument = {
      schemaVersion: '1.0',
      meta: { name: 'Shop', lang: 'en', frame: 'desktop', currentVersion: '1.0.0', columns: [], audiences: {}, staleAfterDays: 30 },
      versions: [],
      flows: [ORDER, SIGN_UP, IDENTITY],
    }
    const linksOfOrder = ({ flows }: FeatureMapDocument) => listCardLinks(flows).filter(({ flowId }) => flowId === 'order')

    const linked = linksOfOrder(selectFlows(document, ['order']).document).map(({ from, to }) => `${from}->${to}`)

    expect(linked).toEqual(['cart->terms', 'welcome->pay'])
  })

  it('reports both in --json', async () => {
    const { stdout } = await buildFlow('--json')
    expect(JSON.parse(stdout)).toMatchObject({ includedFlows: [{ id: 'sign-up', title: 'Sign up' }], leftOut: { uses: ['identity (prove in sign-up)'] } })
  })

  it('embeds each image once', async () => {
    const { html } = await buildFlow()
    expect(countOf(html, Buffer.from(SHOT.replace('one of a kind', 'shot of terms')).toString('base64'))).toBe(1)
  })

  it('hides the hidden fields of the reused flow from readers', async () => {
    const { html } = await buildFlow('--reader')
    expect(html).toContain('"Terms"')
    for (const secret of ['hidden plan', 'src/hidden.ts']) expect(html).not.toContain(secret)
  })
})

describe('commands about a reused flow', () => {
  it('counts places apart from cards in validate', async () => {
    expect((await cli('validate', await makeMap())).stdout).toContain('3 flows, 5 cards, 4 edges, 2 reused flows')
  })

  it('names the source flow in query', async () => {
    const { stdout } = await cli('query', await makeMap(), '--flow', 'order', '--format', 'md')
    expect(stdout).toContain('order → `join` reuses flow `sign-up` (Sign up): Guests only; enter at terms, leave from welcome')
    expect(stdout).toContain('- to: terms in reused flow sign-up (join) ("Guest")')
  })

  it('shoots a reused screen once', async () => {
    const shot: string[] = []
    const browser: CaptureBrowser = {
      shoot: async ({ cardId }) => {
        shot.push(cardId)
        return { ok: true, png: Buffer.from(cardId), isMasked: false }
      },
      isSameScreen: async () => false,
      decode: async () => ({ width: 1, pixels: '' }),
      encode: async (png) => png,
      close: async () => undefined,
    }
    const map = await makeMap()
    const io = { stdout: () => {}, stderr: () => {}, now: () => new Date('2026-12-30T00:00:00Z'), cwd: path.dirname(map) }
    await captureCommand([map, '--base-url', 'http://localhost:3000'], io, async () => browser)
    expect(shot.sort()).toEqual(['cart', 'passport', 'pay', 'terms', 'welcome'])
  })
})
