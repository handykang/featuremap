import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { imageCommand } from '../src/commands/image.js'

let cwd: string

const flow = (id: string) => ({ id, title: id, cards: [{ id: `${id}-card`, title: 'Card' }], edges: [] })

beforeAll(async () => {
  cwd = await mkdtemp(path.join(os.tmpdir(), 'featuremap-image-'))
  const meta = { name: 'Shop', frame: 'desktop', currentVersion: '1.0.0', columns: [{ key: 'web', label: 'Web', kind: 'web' }] }
  await writeFile(path.join(cwd, 'featuremap.json'), JSON.stringify({ schemaVersion: '1.0', meta, flows: [flow('order'), flow('join')] }))
})
afterAll(() => rm(cwd, { recursive: true, force: true }))

describe('featuremap image', () => {
  it.each([
    ['no flow', [], 'choose one flow with --flow (known: order, join)'],
    ['two flows', ['--flow', 'order', '--flow', 'join'], 'choose one flow with --flow'],
    ['an unknown flow', ['--flow', 'pay'], 'unknown flow "pay" (known: order, join)'],
    ['an unknown column', ['--flow', 'order', '--column', 'phone'], 'unknown column "phone" (known: web)'],
    ['an unknown theme', ['--flow', 'order', '--theme', 'blue'], '--theme must be "light" or "dark"'],
    ['a language the map does not have', ['--flow', 'order', '--lang', 'ja'], 'this map has no "ja"'],
    ['a file that is not a PNG', ['--flow', 'order', '--out', 'order.jpg'], '--out must end in .png'],
  ])('stops before opening a browser for %s', async (_, options, message) => {
    const io = { stdout: () => {}, stderr: () => {}, now: () => new Date(), cwd }

    await expect(imageCommand(['featuremap.json', ...options], io)).rejects.toThrow(message)
  })
})
