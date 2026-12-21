import { fileURLToPath } from 'node:url'
import { loadFeatureMap } from '@featuremap/schema'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSearchEntries, filterFlowsForView, groupFlows } from '../src/model/filter'
import { buildVersionViewModel } from '../src/model/versions'

const multiFileDir = fileURLToPath(new URL('../../../examples/multi-file', import.meta.url))

describe('filter model', () => {
  let doc: Awaited<ReturnType<typeof loadFeatureMap>>

  beforeAll(async () => {
    doc = await loadFeatureMap(multiFileDir)
  })

  it('groups flows in insertion order by flow.group', () => {
    const groups = groupFlows(doc.flows)

    expect(groups.map((section) => section.group)).toEqual(['Account', 'Shopping', 'Admin'])
    expect(groups[1]?.flows.map((flow) => flow.id)).toEqual(['catalog', 'checkout'])
  })

  it('filters cards by audience and keeps only non-empty flows in all mode', () => {
    const vm = buildVersionViewModel(doc, '1.2.0', '1.1.0', true)

    const adminOnly = filterFlowsForView(vm.targetFlows, {
      selectedFlowId: 'all',
      selectedAudience: 'admin',
      onlyChanged: false,
      cardChangesByKey: vm.cardChangesByKey,
    })

    expect(adminOnly.map((flow) => flow.id)).toEqual(['admin-orders'])
    expect(adminOnly[0]?.cards.map((card) => card.id)).toEqual(['admin-order-list'])
  })

  it('filters down to changed cards only when diff filter is active', () => {
    const vm = buildVersionViewModel(doc, '1.2.0', '1.1.0', true)

    const changedOnly = filterFlowsForView(vm.targetFlows, {
      selectedFlowId: 'all',
      selectedAudience: null,
      onlyChanged: true,
      cardChangesByKey: vm.cardChangesByKey,
    })
    const cardIds = changedOnly.flatMap((flow) => flow.cards.map((card) => card.id))

    expect(cardIds).toEqual(
      expect.arrayContaining(['login-error', 'login-social', 'product-detail', 'order-complete', 'admin-order-list']),
    )
    expect(cardIds).not.toContain('cart')
  })

  it('builds searchable entries containing code, routes, 5W1H and diff status', () => {
    const vm = buildVersionViewModel(doc, '1.2.0', '1.1.0', true)

    const entries = buildSearchEntries(doc, vm)
    const complete = entries.find((entry) => entry.cardId === 'order-complete')

    expect(complete?.code).toBe('K3')
    expect(complete?.routes).toContain('/checkout/complete')
    expect(complete?.diffType).toBe('added')
    expect(complete?.keywords).toContain('Automatic redirect.')
  })
})
