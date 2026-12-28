import { describe, expect, it } from 'vitest'
import { FeatureMapValidationError, loadFeatureMap, safeParseFeatureMap, type Story } from '../src/index.js'
import { makeRawDocument, makeTempDir, writeJson, writeMultiFileProject } from './factories.js'

function makeStory(overrides: Partial<Story> = {}): Story {
  return {
    id: 'first-order',
    title: 'First order',
    steps: [{ card: 'card-a' }, { card: 'card-b', column: 'app' }, { card: 'card-a' }],
    ...overrides,
  }
}

function messagesFor(...stories: unknown[]): string[] {
  const result = safeParseFeatureMap(makeRawDocument({ stories }))
  return result.ok ? [] : result.issues.map((issue) => `${issue.path}: ${issue.message}`)
}

describe('stories', () => {
  it('accepts a story that visits one card twice and leaves maps without one unchanged', () => {
    expect(messagesFor(makeStory())).toEqual([])
    const without = safeParseFeatureMap(makeRawDocument())
    expect(without.ok && 'stories' in without.value).toBe(false)
  })

  it.each([
    [
      'a card that is not on the map',
      [makeStory({ steps: [{ card: 'card-a' }, { card: 'gone' }] })],
      'stories[0].steps[1].card: card "gone" does not exist in any flow',
    ],
    [
      'a column that is not on the map',
      [makeStory({ steps: [{ card: 'card-a', column: 'tv' }] })],
      'stories[0].steps[0].column: column "tv" is not a key of meta.columns',
    ],
    ['two stories with one id', [makeStory(), makeStory()], 'stories: duplicate story id "first-order"'],
  ])('rejects %s', (_, stories, message) => {
    expect(messagesFor(...stories)).toEqual([message])
  })

  it('rejects a story without steps', () => {
    expect(messagesFor(makeStory({ steps: [] }))).toHaveLength(1)
  })

  it('loads stories/*.json of a multi-file map in file name order and reports the broken file', async () => {
    const root = await makeTempDir()
    await writeMultiFileProject(root)
    await writeJson(root, 'stories/02-return.json', makeStory({ id: 'return' }))
    await writeJson(root, 'stories/01-order.json', { $schema: 'v1-story.json', ...makeStory() })
    expect((await loadFeatureMap(root)).stories).toEqual([makeStory(), makeStory({ id: 'return' })])

    await writeJson(root, 'stories/03-broken.json', { ...makeStory({ id: 'broken' }), titel: 'typo' })
    const error = await loadFeatureMap(root).catch((reason: unknown) => reason)
    expect(error).toBeInstanceOf(FeatureMapValidationError)
    expect((error as FeatureMapValidationError).issues[0]?.file).toBe('stories/03-broken.json')
  })
})
