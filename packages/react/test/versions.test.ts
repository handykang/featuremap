import { fileURLToPath } from 'node:url'
import { loadFeatureMap } from '@featuremap/schema'
import { beforeAll, describe, expect, it } from 'vitest'
import {
  buildVersionViewModel,
  cardKey,
  getDefaultCompareBaseVersion,
  listComparableBaseVersions,
  listVersionOptions,
} from '../src/model/versions'

const multiFileDir = fileURLToPath(new URL('../../../examples/multi-file', import.meta.url))

describe('versions model', () => {
  let doc: Awaited<ReturnType<typeof loadFeatureMap>>

  beforeAll(async () => {
    doc = await loadFeatureMap(multiFileDir)
  })

  it('lists versions newest-first and marks current version as latest', () => {
    const options = listVersionOptions(doc)

    expect(options.map((entry) => entry.version)).toEqual(['1.2.0', '1.1.0', '1.0.0'])
    expect(options[0]?.isCurrent).toBe(true)
    expect(options[0]?.hasSnapshot).toBe(true)
    expect(options[1]?.hasSnapshot).toBe(true)
  })

  it.each([
    ['1.2.0', '1.1.0'],
    ['1.1.0', '1.0.0'],
    ['1.0.0', '1.2.0'],
  ])('selects default compare base for %s as %s', (target, expectedBase) => {
    expect(getDefaultCompareBaseVersion(doc, target)).toBe(expectedBase)
  })

  it('excludes target version from comparable base options', () => {
    const bases = listComparableBaseVersions(doc, '1.1.0')

    expect(bases.map((entry) => entry.version)).toEqual(['1.2.0', '1.0.0'])
  })

  it('computes diff counts and indexes card changes between 1.0.0 and 1.2.0', () => {
    const vm = buildVersionViewModel(doc, '1.2.0', '1.0.0', true)

    expect(vm.isDiffEnabled).toBe(true)
    expect(vm.diffSummary.cards).toEqual({ added: 3, removed: 0, changed: 3 })
    expect(vm.cardChangesByKey.get(cardKey('checkout', 'order-complete'))?.type).toBe('added')
    expect(vm.cardChangesByKey.get(cardKey('checkout', 'payment'))?.type).toBe('changed')
    expect(vm.baseCardsByKey.get(cardKey('checkout', 'payment'))?.conditions?.how).toBe('Full page.')
  })

  it('skips diff computation when diff mode is disabled', () => {
    const vm = buildVersionViewModel(doc, '1.2.0', '1.0.0', false)

    expect(vm.isDiffEnabled).toBe(false)
    expect(vm.diff).toBeNull()
    expect(vm.diffSummary.cards).toEqual({ added: 0, removed: 0, changed: 0 })
    expect(vm.cardChangesByKey.size).toBe(0)
  })
})
