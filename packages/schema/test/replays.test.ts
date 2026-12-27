import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { FeatureMapValidationError, loadFeatureMap, safeParseFeatureMap, type Replay } from '../src/index.js'
import { makeRawDocument, makeTempDir, writeJson, writeMultiFileProject } from './factories.js'

function makeReplay(overrides: Partial<Replay> = {}): Replay {
  return {
    id: 'buy',
    title: 'Buy',
    video: 'replays/buy.webm',
    size: { width: 1280, height: 800 },
    steps: [
      { card: 'card-a', title: 'Open', startsAt: 0, endsAt: 2, action: { type: 'click', at: 1, x: 0.5, y: 0.5 } },
      { card: 'card-b', title: 'Name', startsAt: 2.5, endsAt: 5, action: { type: 'type', at: 3, until: 4, x: 0.1, y: 0.2, value: 'Lee' } },
    ],
    ...overrides,
  }
}

function messagesFor(...replays: unknown[]): string[] {
  const result = safeParseFeatureMap(makeRawDocument({ replays }))
  return result.ok ? [] : result.issues.map((issue) => `${issue.path}: ${issue.message}`)
}

describe('replays', () => {
  it('accepts a recorded flow and leaves maps without one unchanged', () => {
    expect(messagesFor(makeReplay())).toEqual([])
    const without = safeParseFeatureMap(makeRawDocument())
    expect(without.ok && 'replays' in without.value).toBe(false)
  })

  it('names the step whose card is not on the map', () => {
    const [first] = makeReplay().steps
    expect(messagesFor(makeReplay({ steps: [{ ...first!, card: 'gone' }] }))).toEqual([
      'replays[0].steps[0].card: card "gone" does not exist in any flow',
    ])
  })

  it('rejects two replays with one id', () => {
    expect(messagesFor(makeReplay(), makeReplay())).toEqual(['replays: duplicate replay id "buy"'])
  })

  it.each([
    ['a step that ends before its action', { startsAt: 0, endsAt: 0.5 }],
    ['a step that starts after its action', { startsAt: 1.5, endsAt: 2 }],
  ])('rejects %s', (_, times) => {
    const [first] = makeReplay().steps
    expect(messagesFor(makeReplay({ steps: [{ ...first!, ...times }] }))).toEqual([
      'replays[0].steps: step times must not go backwards',
    ])
  })

  it.each([
    ['no steps', { steps: [] }],
    ['a point outside the screen', { steps: [{ ...makeReplay().steps[0], action: { type: 'click', at: 1, x: 1.2, y: 0 } }] }],
  ])('rejects %s', (_, overrides) => {
    expect(messagesFor({ ...makeReplay(), ...overrides })).not.toEqual([])
  })

  it('loads replays/*.json of a multi-file map and reports the broken file', async () => {
    const root = await makeTempDir()
    await writeMultiFileProject(root)
    await writeJson(root, 'replays/buy.json', makeReplay())
    expect((await loadFeatureMap(root)).replays).toEqual([makeReplay()])

    await writeJson(root, 'replays/broken.json', { ...makeReplay(), video: 3 })
    const error = await loadFeatureMap(root).catch((reason: unknown) => reason)
    expect(error).toBeInstanceOf(FeatureMapValidationError)
    expect((error as FeatureMapValidationError).issues[0]).toMatchObject({ file: 'replays/broken.json', path: 'video' })
  })

  it('keeps the PhotoSorter example connected from step to step', async () => {
    const { replays = [], flows } = await loadFeatureMap(path.resolve(process.cwd(), 'examples/photosorter'))
    const edges = flows.flatMap((flow) => flow.edges.map(({ from, to }) => `${from}>${to}`))
    const moves = replays.flatMap(({ steps }) =>
      steps.slice(1).flatMap(({ card }, index) => (card === steps[index]!.card ? [] : [`${steps[index]!.card}>${card}`])),
    )

    expect(moves).toEqual(['landing>date-result', 'date-result>date-folders'])
    expect(edges).toEqual(expect.arrayContaining(moves))
  })
})
