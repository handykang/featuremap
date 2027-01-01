import { mkdtemp, stat } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { loadChecks, loadFeatureMap } from '@featuremap/schema'
import { leaveOutNewScreens, readEarlierMap } from '../../../tools/viewer-map/earlier-screens.mjs'
import { writeReusedMap } from '../../../tools/viewer-map/sample/reused-map.mjs'
import { writeTranslatedMap } from '../../../tools/viewer-map/sample/translated-map.mjs'
import { loadBundle } from '../src/bundle.js'
import { loadCaptureConfig } from '../src/capture/config.js'
import { planCaptures } from '../src/capture/plan.js'
import { run } from '../src/cli.js'
import { makeIo } from './git-workspace.js'

const repository = fileURLToPath(new URL('../../..', import.meta.url))
const viewerMap = path.join(repository, 'tools/viewer-map')
async function validate(map: string) {
  const { output, io } = makeIo(path.dirname(map))
  const code = await run(['validate', map], io)
  return { code, ...output }
}

const everything = { cards: [], flows: [], columns: [] }

describe('the map of the viewer that pnpm viewer:table photographs', () => {
  it('has an address for every screen it lists', async () => {
    const document = await loadFeatureMap(path.join(viewerMap, 'featuremap.json'))
    const plan = planCaptures(document, await loadCaptureConfig(viewerMap, undefined), everything, { baseUrl: 'http://127.0.0.1:1' })

    expect(plan.filter(({ kind }) => kind === 'skip')).toEqual([])
    expect(plan.map(({ cardId, column }) => `${cardId} ${column}`)).toEqual([
      'canvas desktop',
      'canvas phone',
      'linked desktop',
      'linked phone',
      'many-cards desktop',
      'many-cards phone',
      'list desktop',
      'detail desktop',
      'reader desktop',
      'reader phone',
      'phone-list phone',
      'column desktop',
      'story-preview desktop',
      'reader-broken desktop',
      'saved-story desktop',
      'saved-story phone',
      'saved-story-list desktop',
      'reader-story desktop',
      'reader-story-list phone',
      'checks desktop',
      'checks phone',
      'checks-detail desktop',
      'checks-detail phone',
      'checks-problems desktop',
      'checks-problems phone',
      'checks-list desktop',
      'language desktop',
      'language phone',
      'language-english desktop',
      'language-english phone',
      'language-japanese desktop',
      'language-japanese phone',
      'language-detail desktop',
      'reader-language desktop',
      'reader-language phone',
      'reused-flow desktop',
      'reused-flow phone',
      'reused-all desktop',
      'reused-all phone',
      'reused-source desktop',
      'reused-source phone',
      'reused-detail desktop',
      'reused-list desktop',
      'reused-list phone',
      'move-handle desktop',
      'move-handle phone',
      'move-dragging desktop',
      'move-dragging phone',
      'move-several desktop',
      'move-several phone',
      'move-after desktop',
      'move-after phone',
      'story-film desktop',
      'story-film phone',
      'story-film-area desktop',
      'story-film-area phone',
      'story-film-dark desktop',
      'view-settings desktop',
      'view-settings phone',
      'view-settings-large desktop',
      'view-settings-large phone',
      'view-settings-small desktop',
      'view-settings-small phone',
      'reader-settings desktop',
      'reader-settings phone',
      'flow-image desktop',
      'flow-image phone',
      'flow-image-saved desktop',
      'flow-image-saved phone',
      'no-screens desktop',
      'no-screens phone',
      'unreachable desktop',
      'unreachable phone',
    ])
  })

  it('points at components that exist', async () => {
    const { flows } = await loadFeatureMap(path.join(viewerMap, 'featuremap.json'))
    const files = flows.flatMap(({ cards }) => cards.flatMap(({ agent }) => agent?.codeRefs ?? []))

    await expect(Promise.all(files.map((file) => stat(path.join(repository, file))))).resolves.toHaveLength(files.length)
  })

  it('translates the whole sample map for the language screens', async () => {
    const folder = await mkdtemp(path.join(os.tmpdir(), 'featuremap-translated-'))
    const map = await writeTranslatedMap(path.join(folder, 'map'))

    const { stderr, code } = await validate(map)

    expect({ stderr, code }).toEqual({ stderr: '', code: 0 })
  })

  it.each([1, 3, 8])('has a valid map that reuses a flow of %i cards', async (signUpCards) => {
    const folder = await mkdtemp(path.join(os.tmpdir(), 'featuremap-reused-'))

    await expect(validate(await writeReusedMap(path.join(folder, 'map'), { signUpCards }))).resolves.toMatchObject({ stderr: '', code: 0 })
  })

  it('has checks that fit the sample map', async () => {
    const sample = path.join(viewerMap, 'sample')

    await expect(loadChecks(['checks.json'], await loadFeatureMap(path.join(sample, 'featuremap.json')), sample)).resolves.toMatchObject({ runs: { length: 10 } })
  })

  it('opens a sample map whose images are all there', async () => {
    const { missingAssets, assets } = await loadBundle(path.join(viewerMap, 'sample/featuremap.json'))

    expect(missingAssets).toEqual([])
    expect(assets).toHaveLength(6)
  })
})

describe('the screens of the earlier viewer', () => {
  const mapOf = (views: Record<string, Record<string, object | null>>) => ({
    flows: [{ cards: Object.entries(views).map(([id, columns]) => ({ id, views: columns })) }],
  })

  it('leave out cards and columns that the earlier list does not have', () => {
    const current = mapOf({ list: { desktop: { path: '/' }, phone: { path: '/' } }, checks: { desktop: { path: '/c' } } })

    const { map, newScreens } = leaveOutNewScreens(current, mapOf({ list: { desktop: { path: '/old' } }, gone: { desktop: {} } }))

    expect(map).toEqual(mapOf({ list: { desktop: { path: '/' }, phone: null }, checks: { desktop: null } }))
    expect(newScreens).toEqual(['list · phone', 'checks · desktop'])
  })

  it('are all tried when there is no earlier list', async () => {
    const current = mapOf({ list: { desktop: { path: '/' } } })

    expect(leaveOutNewScreens(current, await readEarlierMap(path.join(viewerMap, 'nope.json')))).toEqual({ map: current, newScreens: [] })
  })
})
