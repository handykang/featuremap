import type { Card, CardChange } from '@featuremap/schema/browser'
import { describe, expect, it } from 'vitest'
import {
  buildCardFileDiffLines,
  buildConditionFieldDiffs,
  formatDiffCopyText,
} from '../src/model/spec-diff'

const baseCard: Card = {
  id: 'payment',
  code: 'K2',
  title: 'Payment',
  conditions: { how: 'Full page.' },
}

const targetCard: Card = {
  id: 'payment',
  code: 'K2',
  title: 'Payment',
  conditions: { how: 'Full page with a payment sheet.', why: 'Creates the order.' },
}

describe('spec-diff helpers', () => {
  it('extracts only changed condition fields', () => {
    const change: CardChange = {
      flowId: 'checkout',
      id: 'payment',
      title: 'Payment',
      type: 'changed',
      conditions: {
        how: { before: 'Full page.', after: 'Full page with a payment sheet.' },
        why: { before: undefined, after: 'Creates the order.' },
      },
    }

    const diffs = buildConditionFieldDiffs(change)

    expect([...diffs.keys()]).toEqual(['why', 'how'])
    expect(diffs.get('how')?.before).toBe('Full page.')
  })

  it('builds added lines for newly added cards and copy text with prefixes', () => {
    const change: CardChange = {
      flowId: 'checkout',
      id: 'order-complete',
      title: 'Order complete',
      type: 'added',
      card: targetCard,
    }

    const lines = buildCardFileDiffLines(change, undefined, targetCard)
    const text = formatDiffCopyText(lines)

    expect(lines.every((line) => line.type === 'added')).toBe(true)
    expect(text.startsWith('+ {')).toBe(true)
  })

  it('builds mixed context, removed and added lines for changed cards', () => {
    const change: CardChange = {
      flowId: 'checkout',
      id: 'payment',
      title: 'Payment',
      type: 'changed',
    }

    const lines = buildCardFileDiffLines(change, baseCard, targetCard)

    expect(lines.some((line) => line.type === 'context')).toBe(true)
    expect(lines.some((line) => line.type === 'removed')).toBe(true)
    expect(lines.some((line) => line.type === 'added')).toBe(true)
  })
})
