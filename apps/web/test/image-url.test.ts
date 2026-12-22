import { describe, expect, it } from 'vitest'
import { resolvePhotoSorterImageUrl } from '../src/image-url'

describe('resolvePhotoSorterImageUrl', () => {
  it('resolves under the root base path', () => {
    expect(resolvePhotoSorterImageUrl('shots/landing-v1.0.webp', '/')).toBe(
      '/demo-shots/photosorter/landing-v1.0.webp',
    )
  })

  it('resolves under a GitHub Pages sub path', () => {
    expect(resolvePhotoSorterImageUrl('shots/landing-v1.0.webp', '/featuremap/')).toBe(
      '/featuremap/demo-shots/photosorter/landing-v1.0.webp',
    )
  })

  it('adds the missing trailing slash on the base path', () => {
    expect(resolvePhotoSorterImageUrl('landing-v1.1.webp', '/featuremap')).toBe(
      '/featuremap/demo-shots/photosorter/landing-v1.1.webp',
    )
  })

  it('leaves absolute URLs alone', () => {
    expect(resolvePhotoSorterImageUrl('https://example.com/a.png', '/featuremap/')).toBe(
      'https://example.com/a.png',
    )
  })
})
