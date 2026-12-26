import { setImmediate as nextTurn } from 'node:timers/promises'
import { describe, expect, it } from 'vitest'
import { readAhead } from '../src/capture/read-ahead.js'

async function collect(limit: number, items = [1, 2, 3, 4, 5]) {
  const running = { now: 0, most: 0 }
  const seen: Array<[number, number]> = []
  const work = async (item: number) => {
    running.now += 1
    running.most = Math.max(running.most, running.now)
    for (let turn = item; turn < 6; turn += 1) await nextTurn()
    running.now -= 1
    return item * 10
  }
  for await (const pair of readAhead(items, limit, work)) seen.push(pair)
  return { seen, most: running.most }
}

describe('readAhead', () => {
  it.each([1, 3, 10])('keeps the order with %i at a time', async (limit) => {
    const { seen, most } = await collect(limit)

    expect(seen).toEqual([[1, 10], [2, 20], [3, 30], [4, 40], [5, 50]])
    expect(most).toBeLessThanOrEqual(limit)
  })

  it('finishes at once with nothing to do', async () => {
    expect((await collect(3, [])).seen).toEqual([])
  })
})
