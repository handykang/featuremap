import { describe, expect, it } from 'vitest'
import { parseDatasetParam, withDatasetParam } from '../src/dataset-param'

describe('parseDatasetParam', () => {
  it.each([
    ['photosorter', 'photosorter'],
    ['chulgang', 'chulgang'],
    ['shopfront', 'shopfront'],
    ['single', 'single'],
    ['multi', 'shopfront'],
    ['unknown', 'photosorter'],
    ['', 'photosorter'],
    [null, 'photosorter'],
  ])('maps %j to %s', (value, expected) => {
    expect(parseDatasetParam(value)).toBe(expected)
  })
})

describe('withDatasetParam', () => {
  it('sets dataset and keeps the rest of the query', () => {
    expect(withDatasetParam('https://x.dev/featuremap/?flow=a&dataset=single', 'chulgang')).toBe(
      'https://x.dev/featuremap/?flow=a&dataset=chulgang',
    )
  })
})
