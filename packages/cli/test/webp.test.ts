import { access, readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { loadFeatureMap } from '@featuremap/schema'
import { describe, expect, it } from 'vitest'
import type { CaptureBrowser } from '../src/capture/browser.js'
import { fingerprintOf } from '../src/capture/fingerprint.js'
import { webpCommand } from '../src/commands/webp.js'
import { makeGitWorkspace, makeIo, type GitWorkspace } from './git-workspace.js'

const PNG_START = Buffer.from('89504e470d0a1a0a', 'hex')
const chunk = (name: string, content: string) => {
  const size = Buffer.alloc(4)
  size.writeUInt32LE(content.length)
  return Buffer.concat([Buffer.from(name), size, Buffer.from(content.length % 2 ? `${content}\0` : content)])
}
const webp = (...chunks: Buffer[]) => Buffer.concat([Buffer.from('RIFF\0\0\0\0WEBP'), ...chunks])
const png = (screen: string) => Buffer.concat([PNG_START, Buffer.from(`IDAT${screen}${' '.repeat(60)}`)])
const jpeg = (screen: string) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.from(`${screen}${' '.repeat(60)}`)])
const lossy = webp(chunk('VP8 ', 'small'))
const lossless = webp(chunk('VP8L', 'x'.repeat(80)))
const decode = (image: Buffer) => ({ width: 1, pixels: image.toString('base64') })

const browser: CaptureBrowser = {
  shoot: async () => ({ ok: false, reason: 'not used' }),
  isSameScreen: async () => false,
  decode: async (image) => decode(image),
  encode: async (image, format) => (format === 'png' ? image : lossy),
  close: async () => undefined,
}

const view = (image: string, extra: object = {}) => ({ web: { path: '/', image, ...extra } })
const card = (id: string, views: object) => ({ id, title: id, views })
const meta = {
  name: 'Shop',
  frame: 'desktop',
  currentVersion: '1.0.0',
  columns: [{ key: 'web', label: 'Web', kind: 'web' }, { key: 'design', label: 'Design', kind: 'figma' }],
}
const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`

async function makeMap(files: Record<string, string | Uint8Array> = {}) {
  const cards = [
    card('home', { ...view('shots/home.png', { shot: { verification: 'verified' } }), design: { image: 'design/home.png' } }),
    card('cart', view('/shots/cart.jpg')),
    card('again', view('shots/home.png')),
  ]
  return makeGitWorkspace({
    'map/featuremap.config.json': json({ schemaVersion: '1.0', meta, versions: [{ version: '0.9.0' }, { version: '0.8.0', snapshot: { flows: [{ id: 'old', title: 'Old', cards: [card('home', view('shots/old.png'))] }] } }] }),
    'map/flows/main.json': json({ id: 'main', title: 'Main', cards }),
    'map/versions/0.9.0.json': json({ schemaVersion: '1.0', version: '0.9.0', flows: [{ id: 'main', title: 'Main', cards: [card('home', view('shots/home.png'))] }] }),
    'map/locales/ko/main.json': json({ cards: { home: { title: '홈', views: { web: { image: 'shots/ko/home.png' } } } } }),
    'map/shots/home.png': png('home'),
    'map/shots/old.png': png('old'),
    'map/shots/ko/home.png': png('홈'),
    'map/shots/cart.jpg': jpeg('cart'),
    'map/design/home.png': png('design'),
    ...files,
  })
}

async function convert({ root }: GitWorkspace, ...argv: string[]) {
  const { io, output } = makeIo(root)
  const code = await webpCommand(['map', ...argv], io, async () => browser)
  return { code, ...output }
}

const exists = (root: string, file: string) => access(path.join(root, 'map', file)).then(() => true, () => false)

describe('featuremap webp', () => {
  it('changes every path to an image: cards, other languages and earlier versions', async () => {
    const workspace = await makeMap()

    const { code, stdout } = await convert(workspace)

    const map = await loadFeatureMap(path.join(workspace.root, 'map'))
    const imagesIn = (flows: typeof map.flows) => flows.flatMap(({ cards }) => cards.flatMap(({ views }) => Object.values(views!).map((shown) => shown!.image)))
    const [first, second] = map.versions.map(({ snapshot }) => imagesIn((snapshot as { flows: typeof map.flows }).flows))
    expect(code).toBe(0)
    expect(imagesIn(map.flows)).toEqual(['shots/home.webp', 'design/home.webp', '/shots/cart.webp', 'shots/home.webp'])
    expect(first).toEqual(['shots/home.webp'])
    expect(second).toEqual(['shots/old.webp'])
    expect(map.locales?.ko?.cards?.home).toMatchObject({ title: '홈', views: { web: { image: 'shots/ko/home.webp' } } })
    expect(await readFile(path.join(workspace.root, 'map/shots/home.webp'))).toEqual(lossy)
    expect(stdout).toMatch(/✓ shots\/home\.png → shots\/home\.webp: 1 KB → 1 KB, \d+% smaller, 3 places/)
    expect(stdout).toMatch(/5 converted: .* smaller/)
  })

  it('converts the images of a reused flow once and keeps the translated subtitle of that place', async () => {
    const reusing = { id: 'reusing', title: 'Reusing', cards: [], uses: ['first', 'second'].map((id) => ({ id, flow: 'main', subtitle: id })), edges: [{ from: 'first', to: 'second' }] }
    const subtitles = { flows: { reusing: { uses: { first: { subtitle: '처음' } } } } }
    const workspace = await makeMap({ 'map/flows/reusing.json': json(reusing), 'map/locales/ko/reusing.json': json(subtitles) })

    const { stdout } = await convert(workspace)

    expect(stdout).toContain('5 converted')
    expect(stdout.match(/✓ shots\/home\.png .* 3 places/g)).toHaveLength(1)
    expect(await readFile(path.join(workspace.root, 'map/flows/reusing.json'), 'utf8')).toBe(json(reusing))
    expect((await loadFeatureMap(path.join(workspace.root, 'map'))).locales?.ko?.flows).toEqual(subtitles.flows)
  })

  it('writes down the pixels of each image of today, so that capture and pr-table know them again', async () => {
    const workspace = await makeMap()

    await convert(workspace)

    const { flows, versions, locales } = await loadFeatureMap(path.join(workspace.root, 'map'))
    const [home, cart, again] = flows[0]!.cards
    expect(home!.views!.web!.shot).toEqual({ verification: 'verified', fingerprint: fingerprintOf(decode(png('home'))) })
    expect(again!.views!.web!.shot).toEqual({ fingerprint: fingerprintOf(decode(png('home'))) })
    expect(locales?.ko?.cards?.home?.views?.web?.shot).toEqual({ fingerprint: fingerprintOf(decode(png('홈'))) })
    expect(home!.views!.design!.shot).toEqual({ fingerprint: fingerprintOf(decode(png('design'))) })
    expect(cart!.views!.web!.shot).toEqual({ fingerprint: fingerprintOf(decode(jpeg('cart'))) })
    expect(JSON.stringify(versions)).not.toContain('fingerprint')
    const originals = (await readdir(path.join(workspace.root, 'map/.featuremap-cache/featuremap.config.json'))).filter((name) => name.endsWith('.png'))
    expect(originals).toHaveLength(3)
  })

  it('keeps the fingerprint that capture wrote for a screenshot someone saved as JPG', async () => {
    const shot = { source: 'capture', fingerprint: `sha256:${'a'.repeat(64)}` }
    const flow = { id: 'main', title: 'Main', cards: [card('cart', view('shots/cart.jpg', { shot }))] }
    const workspace = await makeMap({ 'map/flows/main.json': json(flow), 'map/locales/ko/main.json': json({ cards: {} }) })

    await convert(workspace)

    expect((await loadFeatureMap(path.join(workspace.root, 'map'))).flows[0]!.cards[0]!.views!.web!.shot).toEqual(shot)
  })

  it('changes nothing on a second run', async () => {
    const workspace = await makeMap()
    await convert(workspace)
    workspace.save()

    const { stdout } = await convert(workspace)

    expect(stdout).toBe('= 5 already compressed WebP\nnothing to convert\n')
    expect(workspace.git('status', '--porcelain')).toBe('')
  })

  it('shows the saving and writes nothing with --dry-run', async () => {
    const workspace = await makeMap()

    const { stdout } = await convert(workspace, '--dry-run', '--delete-originals', '--json')

    expect(JSON.parse(stdout)).toMatchObject({ dryRun: true, converted: expect.arrayContaining([{ image: 'shots/home.png', to: 'shots/home.webp', before: png('home').length, after: lossy.length, places: 3 }]) })
    expect(workspace.git('status', '--porcelain', '--ignored')).toBe('')
  })

  it.each([
    ['would get larger', png('').subarray(0, 14), 'WebP would not be smaller'],
    ['moves', Buffer.concat([PNG_START, Buffer.from('acTL....IDAT'), Buffer.alloc(90)]), 'it is animated'],
    ['is another kind of image', Buffer.from(`<svg>${' '.repeat(90)}</svg>`), 'it is not a PNG, JPG or WebP image'],
  ])('leaves an image alone that %s', async (_name, bytes, reason) => {
    const workspace = await makeMap({ 'map/shots/old.png': bytes })

    const { stdout } = await convert(workspace)

    expect(stdout).toContain(`- shots/old.png: left as it is, ${reason}\n`)
    expect(await readFile(path.join(workspace.root, 'map/featuremap.config.json'), 'utf8')).toContain('shots/old.png')
  })

  it('does not write over a file that has the new name', async () => {
    const workspace = await makeMap({ 'map/shots/home.webp': 'someone else', 'map/shots/old.png': lossless })

    const { stdout } = await convert(workspace)

    expect(stdout).toContain('✓ shots/home.png → shots/home-2.webp')
    expect(await readFile(path.join(workspace.root, 'map/shots/home.webp'), 'utf8')).toBe('someone else')
  })

  it('keeps the replaced files, and deletes them later only when nothing mentions them', async () => {
    const workspace = await makeMap({ 'README.md': 'See map/shots/HOME.png', 'docs/other.json': '{"image":"cart.jpg"}' })
    workspace.git('config', 'grep.column', 'true')
    await convert(workspace)
    const afterConverting = await exists(workspace.root, 'shots/old.png')

    const { stdout } = await convert(workspace, '--delete-originals')

    expect(afterConverting).toBe(true)
    expect(stdout).toContain('deleted 1 replaced file: shots/old.png\n')
    expect(stdout).toContain('kept shots/home.png: README.md mentions home.png\n')
    expect(stdout).toContain('kept /shots/cart.jpg: docs/other.json mentions cart.jpg\n')
    expect(await Promise.all(['shots/old.png', 'shots/home.png', 'shots/cart.jpg'].map((file) => exists(workspace.root, file)))).toEqual([false, true, true])
  })

  it('keeps a replaced file that changed since', async () => {
    const workspace = await makeMap()
    await convert(workspace)
    await workspace.write('map/shots/old.png', png('a new drawing'))

    expect((await convert(workspace, '--delete-originals')).stdout).toContain('kept shots/old.png: it changed after it was converted\n')
  })
})
