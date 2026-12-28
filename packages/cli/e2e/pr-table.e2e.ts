import { readdir } from 'node:fs/promises'
import path from 'node:path'
import { chromium } from 'playwright'
import { beforeAll, expect, it } from 'vitest'
import { prTableCommand } from '../src/commands/pr-table.js'
import { makeGitWorkspace, makeIo, singleFileMap } from '../test/git-workspace.js'

const LAUNCH_OPTIONS = { channel: process.env.FEATUREMAP_E2E_CHANNEL }
const BROKEN_PNG = Buffer.from('89504e470d0a1a0a', 'hex')
let pngOf: Record<'red' | 'blue', Buffer>

beforeAll(async () => {
  const browser = await chromium.launch(LAUNCH_OPTIONS)
  const shoot = async (color: string) => {
    const page = await browser.newPage({ viewport: { width: 60, height: 40 } })
    await page.setContent(`<body style="background:${color}">`)
    return page.screenshot()
  }
  pngOf = { red: await shoot('red'), blue: await shoot('blue') }
  await browser.close()
})

const samePixelsInAnotherFile = (png: Buffer) => Buffer.concat([png, Buffer.from('saved again')])

async function makeShop() {
  const ids = ['cart', 'home']
  const cards = ids.map((id) => ({ id, title: id, views: { web: { image: `shots/${id}.png` } } }))
  const { root, write } = await makeGitWorkspace({
    'featuremap.json': singleFileMap(cards),
    'featuremap.capture.mjs': `export default { launchOptions: ${JSON.stringify(LAUNCH_OPTIONS)} }`,
    'shots/cart.png': pngOf.red,
    'shots/home.png': pngOf.red,
  })
  const { io, output } = makeIo(root)
  const prTable = async () => ({ code: await prTableCommand(['featuremap.json', '--out', 'table'], io), ...output })
  return { root, write, prTable }
}

it('leaves out an image that was saved again with the same pixels', async () => {
  const { root, write, prTable } = await makeShop()
  await write('shots/cart.png', pngOf.blue)
  await write('shots/home.png', samePixelsInAnotherFile(pngOf.red))

  const { stdout } = await prTable()

  expect(stdout.match(/^\*\*.*$/gm)).toEqual(['**cart** · Changed'])
  expect(await readdir(path.join(root, 'table'))).toEqual(['01-cart-web-after.png', '01-cart-web-before.png', 'table.md', 'table.png'])
})

it('makes no table when every image kept its pixels', async () => {
  const { root, write, prTable } = await makeShop()
  await write('shots/home.png', samePixelsInAnotherFile(pngOf.red))

  expect(await prTable()).toEqual({ code: 0, stdout: '', stderr: expect.stringMatching(/^no screenshot changed since main/) })
  expect(await readdir(path.join(root, 'table'))).toEqual([])
})

it('keeps a row for an image that can no longer be opened', async () => {
  const { write, prTable } = await makeShop()
  await write('shots/home.png', BROKEN_PNG)

  expect((await prTable()).stdout).toContain('**home** · Changed')
})
