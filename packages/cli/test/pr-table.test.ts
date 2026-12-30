import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { FeatureMapValidationError, type Card } from '@featuremap/schema'
import { fingerprintOf } from '../src/capture/fingerprint.js'
import { prTableCommand } from '../src/commands/pr-table.js'
import { UsageError } from '../src/io.js'
import type { TableBrowser } from '../src/pr-table/browser.js'
import { makeGitWorkspace, makeIo, singleFileMap } from './git-workspace.js'

const IMAGE_URL = 'https://github.com/acme/shop/blob/pr-screenshots/cart/{file}?raw=true'

const card = (id: string, title = id): Card => ({ id, title, views: { web: { path: `/${id}`, image: `shots/${id}.png` } } })

const decode = (image: string | Buffer) => ({ width: 1, pixels: createHash('sha256').update(image).digest('base64') })

const fakeBrowser: TableBrowser = {
  isSameScreen: async (before, after) => before.toString().trimEnd() === after.toString().trimEnd(),
  decode: async (image) => decode(image),
  toPng: async (image) => image,
  drawSheet: async (html) => Buffer.from(html),
  close: async () => undefined,
}

async function prTable(root: string, ...argv: string[]) {
  const { io, output } = makeIo(root)
  await prTableCommand(['featuremap.json', '--out', 'table', ...argv], io, async () => fakeBrowser)
  return output
}

const makeShop = (cards = [card('home'), card('cart'), card('old')], meta = {}) =>
  makeGitWorkspace({
    'featuremap.json': singleFileMap(cards, meta),
    ...Object.fromEntries(cards.map(({ id }) => [`shots/${id}.png`, `old ${id}`])),
  })

const lossyWebp = (text: string) => {
  const size = Buffer.alloc(4)
  size.writeUInt32LE(text.length)
  return Buffer.concat([Buffer.from('RIFF\0\0\0\0WEBPVP8 '), size, Buffer.from(text)])
}
const pixelsOf = (image: string) => fingerprintOf(decode(image))
const webpCard = (fingerprint: string): Card => ({ id: 'cart', title: 'cart', views: { web: { image: 'shots/cart.webp', shot: { fingerprint } } } })

describe('featuremap pr-table and compressed images', () => {
  it.each([
    ['leaves out a screen that was only compressed', pixelsOf('old cart'), false],
    ['lists a screen that changed and was compressed', pixelsOf('new cart'), true],
  ])('%s', async (_name, fingerprint, isListed) => {
    const { root, write } = await makeShop([card('cart')])
    await write('featuremap.json', singleFileMap([webpCard(fingerprint)]))
    await write('shots/cart.webp', lossyWebp('small.'))

    expect((await prTable(root)).stdout.includes('**cart** · Changed')).toBe(isListed)
  })

  it('lists a compressed image that someone replaced without touching its record', async () => {
    const { root, write } = await makeGitWorkspace({ 'featuremap.json': singleFileMap([webpCard(pixelsOf('cart'))]), 'shots/cart.webp': lossyWebp('small.') })
    await write('shots/cart.webp', lossyWebp('others'))

    expect((await prTable(root)).stdout).toContain('**cart** · Changed')
  })
})

describe('featuremap pr-table', () => {
  it('compares every changed, new and removed screen with the point where the branch began', async () => {
    const { root, write } = await makeShop()
    await write('featuremap.json', singleFileMap([card('home'), card('cart'), card('fresh')]))
    await write('shots/cart.png', 'new cart')
    await write('shots/fresh.png', 'new fresh')

    const { stdout } = await prTable(root, '--image-url', IMAGE_URL)

    expect(stdout.match(/^\*\*.*$/gm)).toEqual(['**cart** · Changed', '**fresh** · New screen', '**old** · Removed'])
    expect(stdout.match(/cart\/[^?]+/g)).toEqual([
      'cart/01-cart-web-before.png',
      'cart/01-cart-web-after.png',
      'cart/02-fresh-web-after.png',
      'cart/03-old-web-before.png',
    ])
    expect(await readFile(path.join(root, 'table/01-cart-web-before.png'), 'utf8')).toBe('old cart')
    expect(await readFile(path.join(root, 'table/01-cart-web-after.png'), 'utf8')).toBe('new cart')
  })

  it('writes each side as its own table so that a phone can stack them', async () => {
    const { root, write } = await makeShop([card('cart')])
    await write('shots/cart.png', 'new cart')

    await prTable(root, '--image-url', IMAGE_URL)

    const side = (label: string, file: string) =>
      `<table align="left"><tr><th align="left">${label}</th></tr><tr><td><img src="https://github.com/acme/shop/blob/pr-screenshots/cart/${file}?raw=true" width="360" alt="cart ${label}"></td></tr></table>`
    expect(await readFile(path.join(root, 'table/table.md'), 'utf8')).toBe(
      `**cart** · Changed\n\n${side('Before', '01-cart-web-before.png')}\n${side('After', '01-cart-web-after.png')}\n<br clear="all">\n`,
    )
  })

  it('puts every row into the one-image sheet in the map language', async () => {
    const { root, write } = await makeShop([card('home', '첫 화면'), card('cart', '<장바구니>')], { lang: 'ko' })
    await write('shots/home.png', 'new home')
    await write('shots/cart.png', 'new cart')

    await prTable(root)

    const sheet = await readFile(path.join(root, 'table/table.png'), 'utf8')
    expect(sheet.match(/<tr>/g)).toHaveLength(3)
    expect(sheet).toContain('&lt;장바구니&gt;<small>변경')
  })

  it('clears its own earlier files and keeps everything else in the folder', async () => {
    const { root, write } = await makeShop()
    await write('table/01-mine-before.png', 'made by hand')
    await write('table/notes.txt', 'mine')
    await write('shots/home.png', 'new home')
    await write('shots/cart.png', 'new cart')
    await expect(prTable(root)).rejects.toThrow(/not empty/)
    await prTable(root, '--out', 'again')
    await write('shots/cart.png', 'old cart')
    await write('again/notes.txt', 'mine')

    await prTable(root, '--out', 'again')

    expect(await readdir(path.join(root, 'table'))).toEqual(['01-mine-before.png', 'notes.txt'])
    expect(await readdir(path.join(root, 'again'))).toEqual([
      '01-home-web-after.png',
      '01-home-web-before.png',
      'notes.txt',
      'table.md',
      'table.png',
    ])
  })

  it('leaves no earlier table behind once the change is undone', async () => {
    const { root, write } = await makeShop()
    await write('shots/cart.png', 'new cart')
    await prTable(root)
    await write('shots/cart.png', 'old cart')

    await prTable(root)

    expect(await readdir(path.join(root, 'table'))).toEqual([])
  })

  it('compares a map whose released versions live in another folder', async () => {
    const flows = [{ id: 'main', title: 'Main', cards: [card('home')] }]
    const versions = [{ version: '1.0.0', snapshot: 'released/1.json' }]
    const { root, write } = await makeGitWorkspace({
      'featuremap.json': JSON.stringify({ ...JSON.parse(singleFileMap([card('home')])), versions }),
      'released/1.json': JSON.stringify({ schemaVersion: '1.0', version: '1.0.0', flows }),
      'shots/home.png': 'old home',
    })
    await write('shots/home.png', 'new home')

    expect((await prTable(root)).stdout).toContain('**home** · Changed')
  })

  it('says so when no screenshot changed', async () => {
    const { root, write } = await makeShop()
    await write('featuremap.json', singleFileMap([card('home', 'New title'), card('cart'), card('old')]))

    expect(await prTable(root)).toEqual({ stdout: '', stderr: expect.stringMatching(/^no screenshot changed since main/) })
  })

  it('treats a map that did not exist before as all new', async () => {
    const { root, write } = await makeGitWorkspace({ 'README.md': 'shop' })
    await write('featuremap.json', singleFileMap([card('home')]))
    await write('shots/home.png', 'home')

    expect((await prTable(root)).stdout).toContain('**home** · New screen')
  })

  it('leaves out an image whose file changed but whose pixels did not', async () => {
    const { root, write } = await makeShop()
    await write('shots/home.png', 'old home ')
    await write('shots/cart.png', 'new cart')

    expect((await prTable(root)).stdout.match(/^\*\*.*$/gm)).toEqual(['**cart** · Changed'])
  })

  it('makes no table when only the files changed, not the pixels', async () => {
    const { root, write } = await makeShop()
    await write('shots/home.png', 'old home ')

    expect(await prTable(root)).toEqual({ stdout: '', stderr: expect.stringMatching(/^no screenshot changed since main/) })
    expect(await readdir(path.join(root, 'table'))).toEqual([])
  })

  it.each(['https://example.com/no-placeholder', 'shots/{file}', 'javascript:{file}'])('refuses the image address %s', async (url) => {
    const { root } = await makeShop()

    await expect(prTable(root, '--image-url', url)).rejects.toThrow(/--image-url must be/)
  })
})

async function makeFolder(files: Record<string, string>) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'featuremap-no-git-'))
  for (const [file, content] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(root, file)), { recursive: true })
    await writeFile(path.join(root, file), content)
  }
  return root
}

const mapFolder = (name: string, cards: Card[]) => {
  const { flows, ...config } = JSON.parse(singleFileMap(cards)) as { flows: unknown[] }
  return { [`${name}/featuremap.config.json`]: JSON.stringify(config), [`${name}/flows/main.json`]: JSON.stringify(flows[0]) }
}

describe('featuremap pr-table --before', () => {
  it('compares two maps outside a Git repository', async () => {
    const root = await makeFolder({
      'featuremap.json': singleFileMap([card('home'), card('cart'), card('fresh')]),
      'shots/home.png': 'home',
      'shots/cart.png': 'new cart',
      'shots/fresh.png': 'fresh',
      'before/featuremap.json': singleFileMap([card('home'), card('cart'), card('old')]),
      'before/shots/home.png': 'home',
      'before/shots/cart.png': 'old cart',
      'before/shots/old.png': 'old',
    })

    const { stdout, stderr } = await prTable(root, '--before', 'before/featuremap.json')

    expect(stdout.match(/^\*\*.*$/gm)).toEqual(['**cart** · Changed', '**fresh** · New screen', '**old** · Removed'])
    expect(stderr).toContain(`3 changed compared with ${path.join(root, 'before/featuremap.json')}`)
    expect(await readFile(path.join(root, 'table/01-cart-web-before.png'), 'utf8')).toBe('old cart')
    expect(await readFile(path.join(root, 'table/03-old-web-before.png'), 'utf8')).toBe('old')
  })

  it('compares two map folders', async () => {
    const root = await makeFolder({
      ...mapFolder('now', [card('home')]),
      'now/shots/home.png': 'new home',
      ...mapFolder('past', [card('home')]),
      'past/shots/home.png': 'old home',
    })
    const { io, output } = makeIo(root)

    await prTableCommand(['now', '--before', 'past', '--out', 'table'], io, async () => fakeBrowser)

    expect(output.stdout).toContain('**home** · Changed')
  })

  it('says which map it compared with when nothing changed', async () => {
    const files = { 'featuremap.json': singleFileMap([card('home')]), 'shots/home.png': 'home' }
    const root = await makeFolder(files)
    const before = await makeFolder(files)

    expect(await prTable(root, '--before', `${before}/featuremap.json`)).toEqual({
      stdout: '',
      stderr: `no screenshot changed compared with ${before}/featuremap.json\n`,
    })
  })

  it('refuses --since next to --before', async () => {
    const { root } = await makeShop()

    await expect(prTable(root, '--before', 'featuremap.json', '--since', 'main')).rejects.toThrow(UsageError)
  })

  it('refuses an earlier map that does not exist', async () => {
    const { root } = await makeShop()

    await expect(prTable(root, '--before', 'nowhere')).rejects.toThrow(FeatureMapValidationError)
  })
})
