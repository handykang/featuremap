import { mkdir, mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { run } from '../src/cli.js'
import { startDevServer, type DevServer } from '../src/dev-server.js'

const SECRET = 'zq-secret'
const DEVELOPER_TEXT = {
  agent: { routes: [`/${SECRET}`], codeRefs: [`src/${SECRET}.ts`], guards: [SECRET], testRefs: [`${SECRET}.test.ts`] },
  note: SECRET,
  keywords: [SECRET],
  code: SECRET,
}

function makeMap(lang: 'ko' | 'en') {
  const card = {
    id: 'home',
    title: '첫 화면',
    ...DEVELOPER_TEXT,
    conditions: { who: ['guest'], what: '시작한다', when: '처음 왔을 때', where: '주소를 열면', why: SECRET, how: SECRET, ifBlocked: SECRET },
    views: { web: { image: 'shots/home.svg', path: `/${SECRET}` }, design: { node: SECRET, image: `shots/${SECRET}-design.svg` } },
  }
  const oldCard = { ...card, views: { web: { image: `shots/${SECRET}-old.svg` } } }
  const flow = { id: 'main', title: '시작', edges: [] }
  return {
    schemaVersion: '1.0',
    meta: {
      name: '사진 정리',
      lang,
      frame: 'desktop',
      currentVersion: '1.1.0',
      columns: [
        { key: 'web', label: '웹', kind: 'web' },
        { key: 'design', label: 'Design', kind: 'figma' },
      ],
      audiences: { guest: { label: `${SECRET} guest` } },
    },
    versions: [
      { version: '1.1.0', summary: SECRET },
      { version: '1.0.0', summary: SECRET, snapshot: { flows: [{ ...flow, cards: [oldCard] }] } },
    ],
    flows: [{ ...flow, cards: [card] }],
  }
}

async function makeSource(lang: 'ko' | 'en' = 'ko'): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), 'featuremap-reader-'))
  await mkdir(path.join(root, 'shots'))
  const image = '<svg xmlns="http://www.w3.org/2000/svg" />'
  const images = ['shots/home.svg', `shots/${SECRET}-design.svg`, `shots/${SECRET}-old.svg`, 'logo.svg']
  await Promise.all(images.map((file) => writeFile(path.join(root, file), image)))
  await writeFile(path.join(root, 'featuremap.json'), JSON.stringify(makeMap(lang)))
  return root
}

async function cli(cwd: string, ...argv: string[]) {
  let stdout = ''
  let stderr = ''
  const code = await run(argv, { stdout: (text) => (stdout += text), stderr: (text) => (stderr += text), now: () => new Date('2026-12-22T00:00:00Z'), cwd })
  return { code, stdout, stderr }
}

async function findLeaks(directory: string, words: readonly string[]): Promise<string[]> {
  const files = (await readdir(directory, { recursive: true, withFileTypes: true })).filter((entry) => entry.isFile())
  const leaks = await Promise.all(
    files.map(async ({ parentPath, name }) => {
      const file = path.join(parentPath, name)
      const published = `${path.relative(directory, file)}\n${await readFile(file, 'utf8')}`
      return words.some((word) => published.includes(word)) ? [path.relative(directory, file)] : []
    }),
  )
  return leaks.flat()
}

describe('build --reader', () => {
  let source: string
  let out: string

  beforeEach(async () => {
    source = await makeSource()
    out = path.join(source, 'site')
  })

  const build = (...options: string[]) => cli(source, 'build', 'featuremap.json', '-o', 'site', ...options)
  const readIndex = () => readFile(path.join(out, 'index.html'), 'utf8')
  const readBundle = async () => JSON.parse(await readFile(path.join(out, 'featuremap-bundle.json'), 'utf8'))

  it('writes developer information only without --reader', async () => {
    await build()
    expect(await findLeaks(out, [SECRET])).toContain('featuremap-bundle.json')

    await build('--reader')
    expect(await findLeaks(out, [SECRET, source])).toEqual([])
  })

  it('copies only the images a reader sees', async () => {
    await build('--reader')

    expect(await readdir(path.join(out, 'featuremap-assets/shots'))).toEqual([expect.stringMatching(/^home-[0-9a-f]{8}\.svg$/)])
  })

  it('passes home, logo and theme to the viewer', async () => {
    const result = await build('--reader', '--home', '/', '--logo', 'logo.svg', '--theme', 'dark', '--base', '/featuremap/')

    expect(result).toMatchObject({ code: 0, stderr: '' })
    expect((await readBundle()).reader).toEqual({ theme: 'dark', home: '/', logo: './logo.svg' })
    expect(await readdir(out)).toContain('logo.svg')
    const html = await readIndex()
    expect(html).toContain('<html lang="ko" class="dark">')
    expect(html).toContain('<base href="/featuremap/" />')
    expect(html).not.toContain('prefers-color-scheme')
  })

  it('follows the device theme by default', async () => {
    await build('--reader')

    expect((await readBundle()).reader).toEqual({ theme: 'system' })
    expect(await readIndex()).toContain('prefers-color-scheme: dark')
  })

  it('keeps the button text and address, also when the address has a "="', async () => {
    await build('--reader', '--button', '내 영상 분석=/analysis?from=map')

    expect((await readBundle()).reader.button).toEqual({ label: '내 영상 분석', href: '/analysis?from=map' })
  })

  it('writes the favicon, description, top bar color and page transition', async () => {
    await build('--reader', '--logo', 'logo.svg', '--theme', 'dark')

    const html = await readIndex()
    expect(html).toContain('<link rel="icon" type="image/svg+xml" href="./logo.svg" />')
    expect(html).toMatch(/<meta name="description" content="사진 정리[^"]+시작" \/>/)
    expect(html).toContain('<meta name="theme-color" content="#12141b" />')
    expect(html).toContain('@view-transition { navigation: auto; }')
  })

  it('leaves the head of the developer page alone', async () => {
    await build()

    expect(await readIndex()).not.toMatch(/theme-color|description|view-transition|rel="icon"/)
  })

  it('says which fields a reader does not see', async () => {
    expect((await build('--reader')).stdout).toContain('not on the reader page: conditions.who (1 card), conditions.why (1 card)')
    expect((await build()).stdout).not.toContain('not on the reader page')
  })

  it('counts the screenshots nobody has confirmed, once the map records where they came from', async () => {
    const file = path.join(source, 'featuremap.json')
    const writeShots = async (...shots: Array<Record<string, string> | undefined>) => {
      const map = makeMap('ko')
      const [card] = map.flows[0]!.cards
      const cards = shots.map((shot, index) => ({
        ...card,
        id: `card${index}`,
        views: {
          web: { image: `https://example.com/${index}.png`, ...(shot ? { shot } : {}) },
          design: { image: 'shots/home.svg', shot: { verification: 'rejected' } },
        },
      }))
      await writeFile(file, JSON.stringify({ ...map, flows: [{ ...map.flows[0], cards }] }))
    }

    expect((await build('--reader')).stdout).not.toContain('to check')

    await writeShots({ verification: 'rejected' }, { verification: 'unchecked' }, { source: 'manual' }, undefined, { verification: 'verified' })
    expect((await build('--reader')).stdout).toContain('screenshots on the reader page to check: 1 rejected, 3 not verified\n')
    expect(JSON.parse((await build('--reader', '--json')).stdout).unconfirmedImages).toEqual({ rejected: 1, unverified: 3 })
    expect((await build()).stdout).not.toContain('to check')

    await writeShots({ verification: 'verified' })
    expect((await build('--reader')).stdout).not.toContain('to check')
  })

  it('leaves out the code highlighter, which only the developer page uses', async () => {
    await build('--reader')
    expect(await readdir(path.join(out, 'assets'))).not.toContain('highlight')

    await build()
    expect(await readdir(path.join(out, 'assets'))).toContain('highlight')
    expect((await readdir(path.join(out, 'assets/highlight'))).length).toBeLessThan(15)
  })

  it('gives a retaken image a new address and an unchanged one the same address', async () => {
    const imageOf = async () => (await readBundle()).document.flows[0].cards[0].views.web.image as string
    await build('--reader')
    const first = await imageOf()
    await build('--reader')
    expect(await imageOf()).toBe(first)

    await writeFile(path.join(source, 'shots/home.svg'), '<svg xmlns="http://www.w3.org/2000/svg"><rect /></svg>')
    await build('--reader')

    expect(await imageOf()).not.toBe(first)
    expect(await readFile(path.join(out, 'featuremap-assets', await imageOf()), 'utf8')).toContain('<rect />')
  })

  it('keeps the image names in the developer build', async () => {
    await build()

    expect(await readdir(path.join(out, 'featuremap-assets/shots'))).toContain('home.svg')
  })

  it.each([
    [['--theme', 'light'], 1],
    [['--theme', 'dark'], 0],
  ])('says when the accent is too pale to see with %j', async (theme, notes) => {
    const { stdout } = await build('--reader', '--accent', '#ffe600', ...theme)

    expect(stdout.match(/hard to see on the light background/g) ?? []).toHaveLength(notes)
    expect(await readIndex()).toContain('--primary: #ffe600')
  })

  it.each([
    [['--theme', 'dark'], '--theme works only with --reader'],
    [['--home', '/'], '--home works only with --reader'],
    [['--reader', '--theme', 'blue'], '--theme must be'],
    [['--reader', '--home', 'javascript:alert(1)'], '--home must be'],
    [['--reader', '--home', ' javascript:alert(1)'], '--home must be'],
    [['--button', 'Open=/app'], '--button works only with --reader'],
    [['--accent', '#0f766e'], '--accent works only with --reader'],
    [['--reader', '--button', 'Open'], '--button must be'],
    [['--reader', '--button', '=/app'], '--button must be'],
    [['--reader', '--button', 'Open=javascript:alert(1)'], '--button must be'],
    [['--reader', '--accent', 'teal'], '--accent must be a hex color'],
    [['--reader', '--logo', 'missing.svg'], '--logo does not exist'],
    [['--reader', '--logo', 'featuremap.json'], '--logo must be an image'],
  ])('rejects %j', async (options, message) => {
    const result = await build(...options)

    expect(result.code).not.toBe(0)
    expect(result.stderr).toContain(message)
  })
})

describe('dev --reader', () => {
  let server: DevServer | undefined
  afterEach(async () => {
    await server?.close()
    server = undefined
  })

  async function start(theme: 'light' | 'dark'): Promise<string> {
    const source = await makeSource()
    server = await startDevServer({
      target: path.join(source, 'featuremap.json'),
      port: 0,
      portExplicit: true,
      host: '127.0.0.1',
      reader: { theme, home: '/', logoFile: path.join(source, 'logo.svg'), button: { label: 'Open', href: '/app' } },
    })
    return server.url
  }

  it('serves only the files a reader sees', async () => {
    const url = await start('dark')
    const statusOf = async (file: string) => (await fetch(`${url}/__featuremap/assets/${file}`)).status

    expect(await statusOf('shots/home.svg')).toBe(200)
    expect(await statusOf('featuremap.json')).toBe(403)
    expect(await statusOf(`shots/${SECRET}-old.svg`)).toBe(403)
    expect(await (await fetch(`${url}/`)).text()).toContain('class="dark"')
  })

  it('has the favicon and the button of the built page', async () => {
    const url = await start('light')

    const icon = /<link rel="icon" type="image\/svg\+xml" href="([^"]+)"/.exec(await (await fetch(url)).text())?.[1] ?? ''
    expect((await fetch(new URL(icon, url))).headers.get('content-type')).toBe('image/svg+xml')
    const { reader } = (await (await fetch(`${url}/__featuremap/data.json`)).json()) as { reader: { button: unknown } }
    expect(reader.button).toEqual({ label: 'Open', href: '/app' })
  })

  it('serves the same public data and the logo', async () => {
    const url = await start('light')
    const data = await (await fetch(`${url}/__featuremap/data.json`)).text()

    expect(data).not.toContain(SECRET)
    const { reader } = JSON.parse(data) as { reader: { theme: string; home: string; logo: string } }
    expect(reader).toMatchObject({ theme: 'light', home: '/' })
    const logo = await fetch(new URL(reader.logo, `${url}/`))
    expect(logo.status).toBe(200)
    expect(logo.headers.get('content-type')).toContain('image/svg+xml')
  })
})
