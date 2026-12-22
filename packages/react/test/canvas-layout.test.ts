import type { Flow } from '@featuremap/schema/browser'
import { describe, expect, it } from 'vitest'
import { computeCanvasLayout } from '../src/model/canvas-layout'
import { edgeDiffKey } from '../src/model/versions'

const sampleFlow: Flow = {
  id: 'checkout',
  title: 'Checkout',
  group: 'Shopping',
  cards: [
    { id: 'cart', code: 'K1', title: 'Cart', position: { col: 0, row: 0 } },
    { id: 'payment', code: 'K2', title: 'Payment', position: { col: 1, row: 0 } },
    { id: 'alt', code: 'K3', title: 'Alt', position: { col: 0, row: 1 } },
    { id: 'unplaced', code: 'K4', title: 'Unplaced' },
  ],
  edges: [
    { from: 'cart', to: 'payment', label: 'Pay' },
    { from: 'cart', to: 'alt', label: 'Alternative' },
  ],
}

describe('computeCanvasLayout', () => {
  it('returns an empty viewport for empty flows', () => {
    const layout = computeCanvasLayout([], new Map())

    expect(layout.nodes).toEqual([])
    expect(layout.edges).toEqual([])
    expect(layout.width).toBeGreaterThan(0)
  })

  it('positions explicit grid cards and assigns fallback positions without overlap', () => {
    const layout = computeCanvasLayout([sampleFlow], new Map())
    const byId = new Map(layout.nodes.map((node) => [node.card.id, node]))

    const cart = byId.get('cart')!
    const payment = byId.get('payment')!
    const alt = byId.get('alt')!
    const unplaced = byId.get('unplaced')!

    expect(payment.x).toBeGreaterThan(cart.x)
    expect(alt.y).toBeGreaterThan(cart.y)
    expect(unplaced.x).toBeGreaterThan(payment.x)
  })

  it('computes SVG paths and attaches diff status to edges', () => {
    const edgeChanges = new Map([
      [
        edgeDiffKey('checkout', 'cart', 'payment', 'Pay'),
        { from: 'cart', to: 'payment', label: 'Pay', type: 'added' as const },
      ],
    ])

    const layout = computeCanvasLayout([sampleFlow], edgeChanges)
    const payEdge = layout.edges.find((edge) => edge.to === 'payment')

    expect(payEdge?.diffType).toBe('added')
    expect(payEdge?.path.startsWith('M ')).toBe(true)
    expect(payEdge?.labelX).toBeGreaterThan(0)
  })
})
