import { describe, expect, it } from 'vitest'
import { isSamePage } from '../src/capture/same-page.js'

const at = (path: string) => `http://localhost:3000${path}`

describe('isSamePage', () => {
  it.each([
    ['/', '/'],
    ['/cart', '/cart/'],
    ['/?demo', '/ko/?demo'],
    ['/cart', '/en-US/cart?ref=1#top'],
    ['/ko/cart', '/ko/cart'],
  ])('accepts %s opening as %s', (requested, opened) => {
    expect(isSamePage(at(requested), at(opened))).toBe(true)
  })

  it.each([
    ['/members', '/login'],
    ['/cart', '/ko'],
    ['/ko/cart', '/en/cart'],
    ['/members', '/ko/login'],
  ])('rejects %s opening as %s', (requested, opened) => {
    expect(isSamePage(at(requested), at(opened))).toBe(false)
  })

  it('rejects another site', () => {
    expect(isSamePage(at('/'), 'https://accounts.example.com/')).toBe(false)
  })
})
