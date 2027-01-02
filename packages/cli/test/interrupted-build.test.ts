import { chmod, cp, mkdir, mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { run } from '../src/cli.js'
import { makeIo } from './git-workspace.js'

const example = path.resolve(process.cwd(), 'examples/photosorter')
const picture = 'map/shots/landing-v1.1.webp'
let folder: string

beforeEach(async () => {
  folder = await mkdtemp(path.join(os.tmpdir(), 'featuremap-interrupted-'))
  await cp(example, path.join(folder, 'map'), { recursive: true })
})

const build = (...options: string[]) => run(['build', 'map', ...options], makeIo(folder).io)

it('copies a locked picture that two cards name in different ways', async () => {
  const flows = [{ id: 'join', title: 'Join', edges: [], cards: ['shots/a.png', '/shots/a.png'].map((image, col) => ({ id: `card-${col}`, title: 'Card', position: { col, row: 0 }, views: { web: { image } } })) }]
  const map = { schemaVersion: '1.0', meta: { name: 'Shop', lang: 'en', currentVersion: '1.0.0', frame: 'desktop', columns: [{ key: 'web', label: 'Web', kind: 'web' }] }, flows, versions: [{ version: '1.0.0' }] }
  await mkdir(path.join(folder, 'shop/shots'), { recursive: true })
  await writeFile(path.join(folder, 'shop/featuremap.json'), JSON.stringify(map))
  await writeFile(path.join(folder, 'shop/shots/a.png'), 'picture', { mode: 0o444 })

  expect(await run(['build', 'shop/featuremap.json', '--out', 'site'], makeIo(folder).io)).toBe(0)

  expect(await readdir(path.join(folder, 'site/featuremap-assets/shots'))).toEqual(['a.png'])
})

it('removes what an earlier build left', async () => {
  await build('--out', 'site')
  await writeFile(path.join(folder, 'site/old.html'), 'old')

  await build('--out', 'site')

  expect(await readdir(path.join(folder, 'site'))).not.toContain('old.html')
})

describe('a build that stops in the middle', () => {
  it('can be run again into the same folder', async () => {
    await chmod(path.join(folder, picture), 0o000)
    await expect(build('--out', 'site')).rejects.toThrow('EACCES')
    await chmod(path.join(folder, picture), 0o644)

    expect(await build('--out', 'site')).toBe(0)
  })

  it('keeps the earlier single file and leaves nothing behind', async () => {
    await build('--single-file', '--out', 'map.html')
    const earlier = await readFile(path.join(folder, 'map.html'), 'utf8')
    await chmod(path.join(folder, picture), 0o000)

    await expect(build('--single-file', '--out', 'map.html')).rejects.toThrow('EACCES')

    expect(await readFile(path.join(folder, 'map.html'), 'utf8')).toBe(earlier)
    expect((await readdir(folder)).sort()).toEqual(['map', 'map.html'])
  })
})
