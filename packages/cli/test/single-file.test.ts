import { mkdir, mkdtemp, readFile, rm, truncate, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { run } from '../src/cli.js'
import { toInlineJson, toInlineScript } from '../src/single-file.js'
import { makeIo } from './git-workspace.js'

const CHOSEN = 'chosen-marker'
const OTHER = 'other-marker'
const INTERNAL = 'internal-marker'
const picture = (name: string) => `<svg xmlns="http://www.w3.org/2000/svg"><title>${name}</title></svg>`

function makeCard(id: string, marker: string) {
  return {
    id,
    title: `${marker} ${id}`,
    note: `${INTERNAL} note`,
    conditions: { what: `${marker} what`, why: `${INTERNAL} why` },
    agent: { codeRefs: [`src/${INTERNAL}.ts`] },
    views: { web: { image: `shots/${id}.svg`, text: `${INTERNAL} text` }, design: { image: `shots/${id}-design.svg` } },
  }
}

const pay = { ...makeCard('pay', CHOSEN) }
const done = { ...makeCard('done', CHOSEN) }
const admin = { ...makeCard('admin', OTHER) }
const oldView = (id: string) => ({ web: { image: `shots/${id}-old.svg` } })
const video = (id: string, cards: string[]) => ({
  id,
  title: `replay ${id}`,
  video: `replays/${id}.webm`,
  size: { width: 10, height: 10 },
  steps: cards.map((card, index) => ({ card, title: card, startsAt: index, endsAt: index + 1, action: { type: 'click', at: index, x: 0, y: 0 } })),
})
const story = (id: string, cards: string[]) => ({ id, title: `story ${id}`, steps: cards.map((card) => ({ card })) })

const MAP = {
  schemaVersion: '1.0',
  meta: {
    name: 'Shop',
    frame: 'desktop',
    currentVersion: '2.0.0',
    columns: [{ key: 'web', label: 'Web', kind: 'web' }, { key: 'design', label: 'Design', kind: 'figma' }],
  },
  versions: [
    {
      version: '1.0.0',
      snapshot: {
        flows: [
          { id: 'checkout', title: 'Checkout', cards: [{ ...pay, views: oldView('pay') }], edges: [] },
          { id: 'admin', title: OTHER, cards: [{ ...admin, views: oldView('admin') }], edges: [] },
        ],
      },
    },
    { version: '2.0.0' },
  ],
  flows: [
    { id: 'checkout', title: 'Checkout', cards: [pay, done], edges: [{ from: 'pay', to: 'done', label: 'Pay' }] },
    { id: 'admin', title: OTHER, cards: [admin], edges: [] },
  ],
  stories: [story('inside', ['pay', 'done']), story(`${OTHER}-story`, ['pay', 'admin'])],
  replays: [video('buy', ['pay', 'done']), video(`${OTHER}-replay`, ['pay', 'admin'])],
}

const PICTURES = ['pay', 'pay-old', 'pay-design', 'done-design', 'admin', 'admin-old', 'admin-design']
const NO_LEFT_OUT = { storylines: [], replays: [] }

let folder: string

beforeEach(async () => {
  folder = await mkdtemp(path.join(os.tmpdir(), 'featuremap-single-file-'))
  await Promise.all([mkdir(path.join(folder, 'shots')), mkdir(path.join(folder, 'replays'))])
  await Promise.all([
    writeFile(path.join(folder, 'featuremap.json'), JSON.stringify(MAP)),
    ...PICTURES.map((name) => writeFile(path.join(folder, `shots/${name}.svg`), picture(name))),
    writeFile(path.join(folder, 'shots/done.svg'), picture('pay')),
    ...MAP.replays.map(({ id }) => writeFile(path.join(folder, `replays/${id}.webm`), `video of ${id}`)),
  ])
})

async function cli(...argv: string[]) {
  const { output, io } = makeIo(folder)
  const code = await run(argv, io)
  return { code, ...output }
}

const build = (...options: string[]) => cli('build', 'featuremap.json', '--single-file', '--out', 'map.html', ...options)
const readPage = (name = 'map.html') => readFile(path.join(folder, name), 'utf8')

function readEmbedded(html: string): { data: { document: typeof MAP; files: Record<string, string>; checks?: Record<string, unknown[]> }; texts: string[]; whole: string } {
  const texts = [...html.matchAll(/<script type="text\/plain" id="[^"]+" data-type="[^"]+">([^<]*)<\/script>/g)].map(([, text]) => Buffer.from(text!, 'base64').toString())
  const json = /<script>window\.__FEATUREMAP_DATA__ = (.*)<\/script>/.exec(html)?.[1] ?? 'null'
  return { data: JSON.parse(json), texts, whole: [html, ...texts].join('\n') }
}

describe('build --single-file', () => {
  it('puts the viewer, the map and every picture and video into one page that names no other file', async () => {
    const { code, stdout } = await build()

    const html = await readPage()
    const { data, texts } = readEmbedded(html)
    expect(code).toBe(0)
    expect(stdout).toMatch(/map\.html \(\d+\.\d MB, 2 flows, 2 versions, 10 files\)/)
    expect(html.slice(0, html.indexOf('<style>'))).not.toMatch(/ (?:src|href)=/)
    expect(Object.keys(data.files)).toHaveLength(10)
    expect(texts).toContain('video of buy')
  })

  it('embeds pictures with the same content once', async () => {
    await build()

    const { data, texts } = readEmbedded(await readPage())
    expect(data.files['shots/done.svg']).toBe(data.files['shots/pay.svg'])
    expect(texts.filter((text) => text === picture('pay'))).toHaveLength(1)
  })

  it('warns about missing files and about pictures that need the internet', async () => {
    const views = { web: { image: 'shots/none.png' }, design: { image: 'https://example.com/a.png' } }
    await writeFile(path.join(folder, 'featuremap.json'), JSON.stringify({ ...MAP, flows: [...MAP.flows, { id: 'more', title: 'More', cards: [{ id: 'm', title: 'M', views }] }] }))

    const { code, stderr } = await build()

    expect(code).toBe(0)
    expect(stderr).toBe('! missing file: shots/none.png\n! needs the internet: https://example.com/a.png\n')
    expect(await readPage()).toContain('https://example.com/a.png')
  })

  it('says that internal details are inside, but not for a reader page', async () => {
    expect((await build()).stdout).toContain('internal details')
    expect((await build('--reader')).stdout).not.toContain('internal details')
  })

  it('suggests --flow when the file is too heavy to open', async ({ onTestFinished }) => {
    onTestFinished(() => rm(folder, { recursive: true }))
    await truncate(path.join(folder, 'replays/buy.webm'), 80_000_000)

    expect((await build()).stdout).toContain('--flow <id>')
  })

  it('leaves the fields that readers do not see out of the whole file, text and pictures', async () => {
    const logo = path.join(folder, 'shots/pay-old.svg')
    const { code } = await build('--reader', '--logo', logo, '--home', 'https://example.com')

    const { whole } = readEmbedded(await readPage())
    expect(code).toBe(0)
    expect(whole).not.toContain(INTERNAL)
    expect(whole).not.toContain('admin-old')
    expect(whole).not.toContain('-design')
    expect(whole.split(Buffer.from(picture('pay-old')).toString('base64'))).toHaveLength(2)
  })
})

describe('build --flow', () => {
  it('keeps nothing of the other flows: no data, snapshot, storyline, replay or picture', async () => {
    const { code, stdout } = await build('--flow', 'checkout')

    const { data, whole } = readEmbedded(await readPage())
    expect(code).toBe(0)
    expect(whole).toContain(CHOSEN)
    expect(whole).not.toContain(OTHER)
    expect(whole).not.toMatch(/shots\/admin|<title>admin/)
    expect(data.document).toMatchObject({ flows: [{ id: 'checkout' }], stories: [{ id: 'inside' }], replays: [{ id: 'buy' }] })
    expect(stdout).toContain(`left out, because they also pass through other flows: storylines ${OTHER}-story; replays ${OTHER}-replay`)
  })

  it('keeps the older versions of the chosen flow to compare with', async () => {
    await build('--flow', 'checkout')

    const { data, texts } = readEmbedded(await readPage())
    expect(data.document.versions[0]).toMatchObject({ version: '1.0.0', snapshot: { flows: [{ id: 'checkout' }] } })
    expect(texts).toContain(picture('pay-old'))
  })

  it('takes several flows', async () => {
    const { stdout } = await build('--flow', 'admin', '--flow', 'checkout', '--json')

    expect(JSON.parse(stdout)).toMatchObject({ flows: 2, leftOut: NO_LEFT_OUT })
  })

  it('works for a folder too', async () => {
    const { code } = await cli('build', 'featuremap.json', '--flow', 'checkout', '--out', 'site')

    expect(code).toBe(0)
    expect(await readFile(path.join(folder, 'site/featuremap-bundle.json'), 'utf8')).not.toContain(OTHER)
    await expect(readFile(path.join(folder, 'site/featuremap-assets/shots/admin.svg'))).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('refuses an unknown flow and writes nothing', async () => {
    const { code, stderr } = await build('--flow', 'nope')

    expect(code).toBe(1)
    expect(stderr).toContain('unknown flow "nope" (known: checkout, admin)')
    await expect(readPage()).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('leaves out checks that lead to a card of another flow', async () => {
    const scenario = (id: string, from: string, to: string, version = 1) => ({ id, version, from, to, action: `${id} action`, expected: 'It opens' })
    const oldRun = { id: 'r1', scenarioId: 'moved', scenarioVersion: 1, ranAt: '2026-01-02T09:00:00Z', actual: `${OTHER} opened`, result: 'passed' }
    const scenarios = [scenario('stays', 'pay', 'done'), scenario(`${OTHER}-out`, 'pay', 'admin'), scenario(`${OTHER}-in`, 'admin', 'pay'), scenario('moved', 'admin', 'pay'), scenario('moved', 'pay', 'done', 2)]
    await writeFile(path.join(folder, 'checks.json'), JSON.stringify({ schemaVersion: 1, scenarios, runs: [oldRun] }))

    const { stderr } = await build('--flow', 'checkout', '--checks', 'checks.json')

    const { data, whole } = readEmbedded(await readPage())
    expect(data.checks).toEqual({ pay: [expect.objectContaining({ id: 'stays' }), expect.objectContaining({ id: 'moved' })] })
    expect(whole).not.toContain(OTHER)
    expect(stderr).toContain(`these scenarios lead to a card of another flow and are left out:\n    ${OTHER}-out\n`)
  })
})

describe('the file that --single-file writes', () => {
  it('replaces an earlier export', async () => {
    await build()

    expect((await build('--title', 'Second')).code).toBe(0)
    expect(await readPage()).toContain('<title>Second</title>')
  })

  it.each([
    ['another page', 'notes.html', 'exists and is not a map'],
    ['the map itself', 'featuremap.json', 'must end in .html'],
    ['a folder', 'folder.html', 'is a folder'],
  ])('never replaces %s', async (_, name, reason) => {
    await writeFile(path.join(folder, 'notes.html'), '<p>mine</p>')
    await mkdir(path.join(folder, 'folder.html'))
    const readBoth = () => Promise.all(['notes.html', 'featuremap.json'].map(readPage))
    const before = await readBoth()

    const { code, stderr } = await cli('build', 'featuremap.json', '--single-file', '--out', name)

    expect(code).toBe(1)
    expect(stderr).toContain(reason)
    expect(await readBoth()).toEqual(before)
  })

  it.each([
    [['--base', '/map/'], '--base'],
    [['--reader', '--home', '/'], 'full address'],
    [['--reader', '--button', 'Open=/app'], 'full address'],
  ])('refuses %j, which has no meaning without a site', async (options, reason) => {
    const { code, stderr } = await build(...options)

    expect(code).toBe(1)
    expect(stderr).toContain(reason)
  })
})

describe('text inside a script element', () => {
  it.each(['</script>', '</SCRIPT >', '<!--', '<script>', '\u2028\u2029', '"\\'])('keeps %j as data', (text) => {
    const json = toInlineJson({ text })

    expect(json).not.toMatch(/[<\u2028\u2029]/)
    expect(JSON.parse(json)).toEqual({ text })
  })

  it('keeps the meaning of viewer code', () => {
    const code = toInlineScript('["</script>", "<!-- x", /<!--/.test("<!--"), 1 < 2]')

    expect(code).not.toMatch(/<\/script|<!--/)
    expect(new Function(`return ${code}`)()).toEqual(['</script>', '<!-- x', true, true])
  })
})
