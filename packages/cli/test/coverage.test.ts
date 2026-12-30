import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { parseFeatureMap, type Card } from '@featuremap/schema'
import { describe, expect, it } from 'vitest'
import { formatCoverage, measureCoverage } from '../src/coverage.js'
import { makeGitWorkspace, singleFileMap } from './git-workspace.js'

const COLUMNS = [
  { key: 'web', label: 'Web', kind: 'web' },
  { key: 'phone', label: 'Phone app', kind: 'app' },
]

const captured: Card = { id: 'home', title: 'Home', views: { web: { image: 'shots/home.png' } } }

async function measure(cards: Card[], files: Record<string, string> = { 'shots/home.png': 'home' }, locales?: object) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'featuremap-coverage-'))
  for (const [file, content] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(root, file)), { recursive: true })
    await writeFile(path.join(root, file), content)
  }
  const document = parseFeatureMap({ ...JSON.parse(singleFileMap(cards, { columns: COLUMNS })), ...(locales ? { locales } : {}) })
  const coverage = await measureCoverage(document, root)
  return { coverage, text: formatCoverage(coverage, document.meta) }
}

describe('measureCoverage of images in other languages', () => {
  const shown = (id: string, extra: object = {}): Card => ({ id, title: id, views: { web: { image: `shots/${id}.png` }, ...extra } })
  const cards = ['own', 'same', 'left', 'gone'].map((id) => shown(id, id === 'left' ? { phone: { image: 'shots/left.png' } } : {}))
  const files = Object.fromEntries(['own', 'same', 'left', 'gone', 'ko/own'].map((name) => [`shots/${name}.png`, name]))
  const viewsOf = (views: Record<string, object>) => ({ cards: Object.fromEntries(Object.entries(views).map(([id, web]) => [id, { views: { web } }])) })

  it('counts what each language still lacks, in the columns it has images for', async () => {
    const ko = viewsOf({
      own: { image: 'shots/ko/own.png', shot: { verification: 'verified' } },
      same: { sameAsDefault: true },
      gone: { image: 'shots/ko/gone.png' },
    })

    const { coverage, text } = await measure(cards, files, { ko, ja: viewsOf({ own: { note: 'メモ' } }) })

    expect(coverage.languages).toEqual([
      {
        language: 'ko',
        screens: 4,
        own: 1,
        sameAsDefault: 1,
        missing: [{ card: 'left', column: 'web' }, { card: 'gone', column: 'web' }],
        verification: { verified: 1, unchecked: 0, rejected: 0, unknown: 0 },
      },
    ])
    expect(coverage.images.missingFiles).toEqual([{ card: 'gone', column: 'web', language: 'ko', image: 'shots/ko/gone.png' }])
    expect(text).toContain('places whose image file is missing: 1\n  gone  web  ko  shots/ko/gone.png\n')
    expect(text).toContain('ko images: 2/4 · 1 the same as the default\nshown with the default image in ko: 2\n  left  web\n  gone  web\n')
    expect(text).toContain('images: 4 files used in 5 places')
  })

  it('counts a language whose screens all look like the default ones', async () => {
    const same = viewsOf(Object.fromEntries(cards.map(({ id }) => [id, { sameAsDefault: true }])))

    expect((await measure(cards, files, { ko: same })).text).toContain('ko images: 4/4 · 4 the same as the default\n')
  })

  it('counts the cards of a reused flow once', async () => {
    const locales = { ko: viewsOf({ own: { image: 'shots/ko/own.png' } }) }
    const map = parseFeatureMap({ ...JSON.parse(singleFileMap(cards, { columns: COLUMNS })), locales })
    const root = (await makeGitWorkspace(files)).root
    const reusing = { id: 'reusing', title: 'Reusing', cards: [], edges: [], uses: ['first', 'second'].map((id) => ({ id, flow: 'main' })) }

    expect(await measureCoverage({ ...map, flows: [...map.flows, reusing] }, root)).toEqual(await measureCoverage(map, root))
  })

  it('says nothing about languages in a map that has only translated texts', async () => {
    const [plain, translated] = [await measure(cards, files), await measure(cards, files, { ko: { cards: { own: { title: '화면' } } } })]

    expect(translated).toEqual(plain)
    expect(plain.coverage).not.toHaveProperty('languages')
  })
})

describe('measureCoverage', () => {
  it('reports every number of a mixed map', async () => {
    const { coverage } = await measure([
      { ...captured, views: { web: { image: 'shots/home.png', shot: { verification: 'verified' } } } },
      { id: 'fail', title: 'Payment failed', views: { web: null, phone: { note: 'later' } } },
      { id: 'tip', title: 'Tip', kind: 'guide' },
      { id: 'batch', title: 'Night batch', views: { web: null, phone: null } },
      { id: 'new', title: 'New' },
    ])

    expect(coverage).toEqual({
      cards: { total: 5, screens: 3, captured: 1, rate: 0.333, guide: 1, notApplicable: 1, unclassified: 1 },
      columns: [
        { key: 'web', captured: 1, missing: 0, notApplicable: 2, unset: 2 },
        { key: 'phone', captured: 0, missing: 1, notApplicable: 1, unset: 3 },
      ],
      images: { references: 1, files: 1, distinct: 1, external: 0, reused: [], missingFiles: [] },
      verification: { verified: 1, unchecked: 0, rejected: 0, unknown: 0 },
      missing: [
        { flow: 'main', card: 'fail', title: 'Payment failed', columns: ['phone'], isUnclassified: false },
        { flow: 'main', card: 'new', title: 'New', columns: [], isUnclassified: true },
      ],
    })
  })

  it.each<[string, Omit<Card, 'id' | 'title'>, object]>([
    ['a guide with an image', { kind: 'guide', views: { web: { image: 'shots/home.png' } } }, { screens: 0, guide: 1, captured: 0 }],
    ['null in only one of two columns', { views: { web: null } }, { screens: 1, notApplicable: 0, unclassified: 0 }],
    ['an empty views object', { views: {} }, { screens: 1, unclassified: 1 }],
    ['a screen that is not captured yet', { kind: 'screen' }, { screens: 1, unclassified: 0 }],
    ['an empty image', { views: { web: { image: '' } } }, { screens: 1, captured: 0 }],
  ])('classifies %s', async (_name, card, expected) => {
    const { coverage } = await measure([{ id: 'card', title: 'Card', ...card }])

    expect(coverage.cards).toMatchObject(expected)
  })

  it('does not ask for a screenshot of a guide that has only a note', async () => {
    const { coverage } = await measure([{ id: 'tip', title: 'Tip', kind: 'guide', views: { web: { note: 'read this' } } }])

    expect(coverage.columns[0]).toEqual({ key: 'web', captured: 0, missing: 0, notApplicable: 1, unset: 0 })
  })

  it.each(['shots/gone.png', '../outside.png', 'shots'])('does not count %s as captured', async (image) => {
    const { coverage } = await measure([{ id: 'home', title: 'Home', views: { web: { image } } }])

    expect(coverage.cards.captured).toBe(0)
    expect(coverage.images).toMatchObject({ files: 0, missingFiles: [{ card: 'home', column: 'web', image }] })
    expect(coverage.missing).toMatchObject([{ card: 'home', columns: ['web'] }])
  })

  it('finds a file used twice, also when the path is written differently', async () => {
    const { coverage } = await measure([captured, { id: 'again', title: 'Again', views: { phone: { image: '/shots/home.png' } } }])

    expect(coverage.images).toMatchObject({
      references: 2,
      files: 1,
      reused: [{ image: 'shots/home.png', uses: [{ card: 'home', column: 'web' }, { card: 'again', column: 'phone' }] }],
    })
  })

  it('counts copies of one image as two files with one content', async () => {
    const { coverage } = await measure(
      [captured, { id: 'copy', title: 'Copy', views: { web: { image: 'shots/copy.png' } } }],
      { 'shots/home.png': 'same', 'shots/copy.png': 'same' },
    )

    expect(coverage.images).toMatchObject({ files: 2, distinct: 1, reused: [] })
  })

  it('counts an external image as captured without looking for a file', async () => {
    const { coverage } = await measure([{ id: 'home', title: 'Home', views: { web: { image: 'https://example.com/home.png' } } }])

    expect(coverage.cards.captured).toBe(1)
    expect(coverage.images).toMatchObject({ references: 1, files: 0, external: 1, missingFiles: [] })
  })

  it('has no rate when there is no screen', async () => {
    const { coverage, text } = await measure([{ id: 'tip', title: 'Tip', kind: 'guide' }])

    expect(coverage.cards.rate).toBeNull()
    expect(text).toContain('screens: 0/0 captured · 1 guide card\n')
  })
})

describe('formatCoverage', () => {
  it('lists what to capture and asks for the kind of unclassified cards', async () => {
    const { text } = await measure([
      captured,
      { id: 'fail', title: 'Payment failed', views: { web: { image: 'shots/gone.png' }, phone: {} } },
      { id: 'new', title: 'New' },
    ])

    expect(text).toBe(
      [
        'screens: 1/3 captured (33%)',
        'columns: Web 1/2 · Phone app 0/1',
        'images: 1 file used in 1 place, 1 with different content',
        'places whose image file is missing: 1',
        '  fail  web  shots/gone.png',
        'screens not captured: 2',
        '  main  fail  Payment failed  (web, phone)',
        '  main  new  New  (no views, no kind)',
        '1 card with no views and no kind: set "kind" to "guide" if the card has no screen, or to "screen" if it is not captured yet',
        '',
      ].join('\n'),
    )
  })

  it('does not round up to full coverage while a screen is missing', async () => {
    const many = Array.from({ length: 2999 }, (_, index) => ({ ...captured, id: `home-${index}` }))

    const { coverage, text } = await measure([...many, { id: 'last', title: 'Last', kind: 'screen' }])

    expect(coverage.cards.rate).toBe(0.999)
    expect(text).toContain('screens: 2999/3000 captured (99%)')
  })
})
