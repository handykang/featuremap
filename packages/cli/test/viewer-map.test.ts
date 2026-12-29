import { stat } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { loadChecks, loadFeatureMap } from '@featuremap/schema'
import { leaveOutNewScreens, readEarlierMap } from '../../../tools/viewer-map/earlier-screens.mjs'
import { loadBundle } from '../src/bundle.js'
import { loadCaptureConfig } from '../src/capture/config.js'
import { planCaptures } from '../src/capture/plan.js'

const repository = fileURLToPath(new URL('../../..', import.meta.url))
const viewerMap = path.join(repository, 'tools/viewer-map')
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
    ])
  })

  it('points at components that exist', async () => {
    const { flows } = await loadFeatureMap(path.join(viewerMap, 'featuremap.json'))
    const files = flows.flatMap(({ cards }) => cards.flatMap(({ agent }) => agent?.codeRefs ?? []))

    await expect(Promise.all(files.map((file) => stat(path.join(repository, file))))).resolves.toHaveLength(files.length)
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
