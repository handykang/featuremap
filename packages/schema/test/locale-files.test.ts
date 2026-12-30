import { beforeEach, describe, expect, it } from 'vitest'
import { FeatureMapValidationError, loadFeatureMap } from '../src/index.js'
import { makeRawDocument, makeTempDir, writeJson, writeMultiFileProject } from './factories.js'

let root: string

beforeEach(async () => {
  root = await makeTempDir()
})

const issuesOf = async (target: string) => {
  const error = await loadFeatureMap(target).then(() => null, (reason: unknown) => reason)
  return error instanceof FeatureMapValidationError ? error.issues : error
}

describe('locales/<language>/*.json', () => {
  beforeEach(() => writeMultiFileProject(root))

  it('joins the files of a language and leaves blank texts and recorded originals out', async () => {
    await writeJson(root, 'locales/ko/a.json', { $schema: 'x', cards: { 'card-a': { title: '카드 가' }, 'card-b': { title: '' } } })
    await writeJson(root, 'locales/ko/b.json', { cards: { 'card-b': { title: '카드 나' } }, source: { 'cards.card-b.title': { text: 'Card B', fingerprint: 'a'.repeat(12) } } })

    expect((await loadFeatureMap(root)).locales).toEqual({ ko: { cards: { 'card-a': { title: '카드 가' }, 'card-b': { title: '카드 나' } } } })
  })

  it('adds nothing to a map whose templates are all blank', async () => {
    await writeJson(root, 'locales/ko/a.json', { cards: { 'card-a': { title: '' } } })

    expect(await loadFeatureMap(root)).not.toHaveProperty('locales')
  })

  it('names the file of a translation whose card is gone', async () => {
    await writeJson(root, 'locales/ko/a.json', { cards: { gone: { title: '없음' } } })

    expect(await issuesOf(root)).toEqual([{ file: 'locales/ko/a.json', path: 'cards.gone', message: 'card "gone" does not exist in any flow' }])
  })

  it('keeps the record of an image of its own, and of a screen that looks the same', async () => {
    const shot = { source: 'capture', masked: true, capturedAt: '2026-02-02' }
    await writeJson(root, 'flows/images.json', { id: 'images', title: 'Images', cards: ['own', 'same'].map((id) => ({ id, title: id, views: { web: { image: `${id}.webp` } } })) })
    const cards = { own: { views: { web: { image: 'ko/own.webp', checkedAt: '2026-02-02', shot } } }, same: { views: { web: { sameAsDefault: true, checkedAt: '2026-02-02' } } } }
    await writeJson(root, 'locales/ko/a.json', { cards })

    expect((await loadFeatureMap(root)).locales).toEqual({ ko: { cards } })
  })

  it('refuses two translations of one text', async () => {
    await writeJson(root, 'locales/ko/a.json', { cards: { 'card-a': { title: '가' } } })
    await writeJson(root, 'locales/ko/b.json', { cards: { 'card-a': { title: '나' } } })

    expect(await issuesOf(root)).toEqual([{ file: 'locales/ko/b.json', path: 'cards.card-a.title', message: 'already translated in locales/ko/a.json' }])
  })

  it.each([
    ['locales/fr/a.json', 'locales/fr', /not a supported language/],
    ['locales/en/a.json', 'locales/en', /default language/],
    ['locales/a.json', 'locales/a.json', /folder of their language/],
  ])('refuses %s', async (file, named, message) => {
    await writeJson(root, file, {})

    expect(await issuesOf(root)).toEqual([{ file: named, path: '', message: expect.stringMatching(message) }])
  })
})

describe('locales in a map of one file', () => {
  it('reads them, and names the place of one whose card is gone', async () => {
    await writeJson(root, 'map.json', makeRawDocument({ locales: { ja: { cards: { 'card-a': { title: 'カード' } } } } }))
    await writeJson(root, 'broken.json', makeRawDocument({ locales: { ja: { cards: { gone: { title: 'カード' } } } } }))

    expect((await loadFeatureMap(`${root}/map.json`)).locales?.ja?.cards).toEqual({ 'card-a': { title: 'カード' } })
    expect(await issuesOf(`${root}/broken.json`)).toEqual([{ file: 'broken.json', path: 'locales.ja.cards.gone', message: 'card "gone" does not exist in any flow' }])
  })
})
