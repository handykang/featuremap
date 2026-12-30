import { access, readdir, readFile, rm } from 'node:fs/promises'
import path from 'node:path'
import { loadFeatureMap } from '@featuremap/schema'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { recognizeImage } from '../src/capture/image-format.js'
import { run } from '../src/cli.js'
import { makeGitWorkspace, makeIo, singleFileMap } from '../test/git-workspace.js'
import { startSite, type Site } from './site.js'

const COLUMNS = [{ key: 'web', label: 'Web', kind: 'web' }]
const LAUNCH = `launchOptions: { channel: ${JSON.stringify(process.env.FEATUREMAP_E2E_CHANNEL)} }`
const DOT = `afterOpen: ({ page }) => page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<i style="position:fixed;left:900px;top:500px;height:2px;width:4px;background:#123"></i>'))`
let site: Site

beforeAll(async () => {
  site = await startSite()
})
afterAll(() => site.close())

async function makeWorkspace(cards: Array<{ id: string; path: string; image?: string }>, config = '') {
  const map = singleFileMap(cards.map(({ id, ...web }) => ({ id, title: id, views: { web } })), { lang: 'ko', columns: COLUMNS })
  const workspace = await makeGitWorkspace({
    'featuremap.json': map,
    'featuremap.capture.mjs': `export default { ${LAUNCH}, ${config} }`,
    'dot.mjs': `export default { ${LAUNCH}, maxDiffPixels: 8, ${DOT} }`,
    'line.mjs': `export default { ${LAUNCH}, afterOpen: ({ page }) => page.evaluate(() => document.body.prepend('new line')) }`,
  })
  const { root } = workspace
  const featuremap = async (command: string, ...argv: string[]) => {
    const { io, output } = makeIo(root)
    const code = await run([command, path.join(root, 'featuremap.json'), ...argv], io)
    return { code, ...output }
  }
  const capture = async (...argv: string[]) => {
    const { stdout, stderr } = await featuremap('capture', '--base-url', site.url, '--json', ...argv)
    if (stdout === '') throw new Error(stderr)
    return (JSON.parse(stdout) as { results: Array<{ status: string; ignored?: { pixels: number } }> }).results
  }
  const statuses = async (...argv: string[]) => (await capture(...argv)).map(({ status }) => status)
  const read = (file: string) => readFile(path.join(root, file))
  return { ...workspace, featuremap, capture, statuses, read }
}

async function makeConvertedShop() {
  const shop = await makeWorkspace([
    { id: 'dense', path: '/dense', image: 'shots/dense.png' },
    { id: 'login', path: '/login', image: 'shots/login.png' },
  ])
  expect(await shop.statuses()).toEqual(['saved', 'saved'])
  shop.save()
  shop.git('branch', '--force', 'main')
  const { stdout } = await shop.featuremap('webp', '--json')
  return { ...shop, stdout }
}

it('turns a map of PNG files into small WebP files that the next capture leaves alone', async () => {
  const { stdout, ...shop } = await makeConvertedShop()
  const converted = await Promise.all(['featuremap.json', 'shots/dense.webp', 'shots/login.webp'].map(shop.read))

  expect(JSON.parse(stdout).converted.map(({ to }: { to: string }) => to)).toEqual(['shots/dense.webp', 'shots/login.webp'])
  expect(recognizeImage(converted[1]!)).toMatch(/^webp/)
  expect(await shop.statuses()).toEqual(['unchanged', 'unchanged'])
  expect((await shop.featuremap('webp')).stdout).toContain('nothing to convert')
  expect(await Promise.all(['featuremap.json', 'shots/dense.webp', 'shots/login.webp'].map(shop.read))).toEqual(converted)
  expect((await shop.featuremap('pr-table', '--out', 'table')).stderr).toMatch(/^no screenshot changed/)
})

it('takes a changed screen again after the replaced PNG files are deleted', async () => {
  const shop = await makeConvertedShop()

  expect((await shop.featuremap('webp', '--delete-originals')).stdout).toContain('deleted 2 replaced files')
  await expect(access(path.join(shop.root, 'shots/dense.png'))).rejects.toThrow()
  expect(await shop.statuses('--config', 'line.mjs')).toEqual(['saved', 'saved'])
  expect((await shop.featuremap('pr-table', '--out', 'table')).stdout).toContain('**dense** · 변경')
  expect((await readdir(path.join(shop.root, 'table'))).filter((name) => name.endsWith('.png'))).toContain('01-dense-web-after.png')
})

it('knows a compressed new image again, by its few changed pixels here and by its fingerprint elsewhere', async () => {
  const shop = await makeWorkspace([{ id: 'dense', path: '/dense' }])
  expect(await shop.statuses()).toEqual(['saved'])
  const taken = await shop.read('shots/dense-web.webp')
  expect(recognizeImage(taken)).toBe('webp-lossy')

  expect(await shop.capture('--config', 'dot.mjs')).toMatchObject([{ status: 'unchanged', ignored: { pixels: 8 } }])
  await rm(path.join(shop.root, '.featuremap-cache'), { recursive: true })
  expect(await shop.statuses()).toEqual(['unchanged'])
  expect(await shop.read('shots/dense-web.webp')).toEqual(taken)
  expect(await shop.statuses('--config', 'line.mjs')).toEqual(['saved'])
})

it('follows imageFormat', async () => {
  const shop = await makeWorkspace(
    ['small', 'exact', 'png'].map((id) => ({ id, path: '/dense' })),
    `cards: { exact: { imageFormat: 'webp-lossless' }, png: { imageFormat: 'png' } }`,
  )

  await shop.statuses()

  const images = await Promise.all(['small-web.webp', 'exact-web.webp', 'png-web.png'].map((name) => shop.read(`shots/${name}`)))
  expect(images.map(recognizeImage)).toEqual(['webp-lossy', 'webp-lossless', 'png'])
  expect(images[0]!.length).toBeLessThan(images[2]!.length / 2)
})

const LANGUAGES = ['--lang', 'ko', '--lang', 'en', '--lang', 'ja']
const BY_ADDRESS = `languages: { en: { path: (address, { cardId }) => cardId === 'cart' ? '/en' + address : address }, ja: { path: (address, { cardId }) => cardId === 'cart' ? '/ja' + address : address } }`
const click = (name: string) => `{ afterOpen: ({ page }) => page.getByRole('button', { name: '${name}' }).click() }`
const BY_BUTTON = `cards: { settings: { languages: { en: ${click('EN')}, ja: ${click('JA')} } } }`

async function makeTranslatedShop(ids: string[], config: string) {
  const shop = await makeWorkspace(ids.map((id) => ({ id, path: `/${id}` })), config)
  const imagesOf = async (id: string) => {
    const { locales } = await loadFeatureMap(path.join(shop.root, 'featuremap.json'))
    return ['en', 'ja'].map((language) => locales![language as 'en' | 'ja']!.cards![id]!.views!.web!.image ?? 'default')
  }
  const coverage = async () => JSON.parse((await shop.featuremap('validate', '--coverage', '--json')).stdout).coverage.languages
  return { ...shop, imagesOf, coverage }
}

it.each([
  ['the browser', 'greeting', ''],
  ['the address', 'cart', BY_ADDRESS],
  ['a button', 'settings', BY_BUTTON],
])('takes the screens of three languages when %s chooses the language', async (_, id, config) => {
  const shop = await makeTranslatedShop([id], config)

  expect(await shop.statuses(...LANGUAGES)).toEqual(['saved', 'saved', 'saved'])
  expect(await shop.imagesOf(id)).toEqual([`shots/en/${id}-web.webp`, `shots/ja/${id}-web.webp`])
  const images = await Promise.all([`shots/${id}-web.webp`, `shots/en/${id}-web.webp`, `shots/ja/${id}-web.webp`].map(shop.read))
  expect(new Set(images.map((image) => image.toString('base64'))).size).toBe(3)

  const before = await shop.read('featuremap.json')
  expect(await shop.statuses(...LANGUAGES)).toEqual(['unchanged', 'unchanged', 'unchanged'])
  expect(await shop.read('featuremap.json')).toEqual(before)
  expect(await shop.coverage()).toMatchObject(['en', 'ja'].map((language) => ({ language, own: 1, sameAsDefault: 0, missing: [] })))
})

it('uses the default image for a screen that looks the same in every language, next to one that does not', async () => {
  const shop = await makeTranslatedShop(['cart', 'colors'], BY_ADDRESS)

  expect(await shop.statuses(...LANGUAGES)).toEqual([...Array(4).fill('saved'), 'unchanged', 'unchanged'])
  expect(await shop.imagesOf('cart')).toEqual(['shots/en/cart-web.webp', 'shots/ja/cart-web.webp'])
  expect(await shop.imagesOf('colors')).toEqual(['default', 'default'])

  const before = await shop.read('featuremap.json')
  expect(await shop.statuses('--card', 'colors', ...LANGUAGES)).toEqual(['unchanged', 'unchanged', 'unchanged'])
  expect(await shop.read('featuremap.json')).toEqual(before)
  expect(await shop.coverage()).toMatchObject(['en', 'ja'].map((language) => ({ language, own: 1, sameAsDefault: 1, missing: [] })))
})
