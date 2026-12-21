import { describe, expect, it } from 'vitest'
import { evaluateFreshness, latestCheckedDate } from '../src/model/freshness'

describe('freshness model', () => {
  const pinnedNow = new Date(Date.UTC(2026, 11, 22))

  it.each([
    ['2026-12-22', 30, { daysOld: 0, isStale: false }],
    ['2026-11-22', 30, { daysOld: 30, isStale: false }],
    ['2026-11-21', 30, { daysOld: 31, isStale: true }],
    ['2026-12-30', 30, { daysOld: 0, isStale: false }],
  ])('evaluates %s against threshold %i days', (date, threshold, expected) => {
    expect(evaluateFreshness(date, threshold, pinnedNow)).toEqual(expected)
  })

  it.each([undefined, '', '2026-13-01', 'not-a-date'])(
    'returns null for missing or invalid date %s',
    (value) => {
      expect(evaluateFreshness(value, 30, pinnedNow)).toBeNull()
    },
  )

  it('picks the latest checkedAt date across views', () => {
    const result = latestCheckedDate({
      figma: {},
      web: { checkedAt: '2026-11-20' },
      app: { checkedAt: '2026-12-01' },
    })

    expect(result).toBe('2026-12-01')
  })
})
