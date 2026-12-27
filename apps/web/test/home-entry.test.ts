import { describe, expect, it } from 'vitest'
import { sharedLinks } from './viewer-links'
import { demoLanguage, parseLanguage, parseTheme, resolveRedirect, type HomeVisit } from '../src/home/entry'

const visit = (overrides: Partial<HomeVisit> = {}): HomeVisit => ({
  page: 'en',
  search: '',
  hash: '',
  browserLanguages: ['en-US'],
  savedLanguage: null,
  ...overrides,
})

describe('links shared before the demo moved', () => {
  it.each(sharedLinks)('sends %s to the demo unchanged', (search) => {
    expect(resolveRedirect(visit({ search }))).toBe(`./demo/${search}`)
  })

  it('keeps the hash and wins over the browser language', () => {
    expect(resolveRedirect(visit({ search: '?card=landing', hash: '#x', browserLanguages: ['ko-KR'] }))).toBe('./demo/?card=landing#x')
  })

  it('reaches the demo from the Korean page too', () => {
    expect(resolveRedirect(visit({ page: 'ko', search: '?view=list' }))).toBe('../demo/?view=list')
  })

  it.each(sharedLinks)('sends %s to the demo even when a language is named', (search) => {
    expect(resolveRedirect(visit({ search: `${search}&lang=ko` }))).toBe(`./demo/${search}&lang=ko`)
  })

  it.each(['?utm_source=x', '?fbclid=1', '?viewer=1'])('leaves %s on the home page', (search) => {
    expect(resolveRedirect(visit({ search }))).toBeNull()
  })
})

describe('home page language', () => {
  it.each([
    [['ko-KR', 'en'], null, './ko/'],
    [['ja', 'ko'], null, './ko/'],
    [['en-US', 'ko'], null, null],
    [['fr'], null, null],
    [[], null, null],
    [['ko'], 'en', null],
    [['en'], 'ko', './ko/'],
    [['ko'], 'broken', './ko/'],
  ])('browser %j with saved %j goes to %j', (browserLanguages, savedLanguage, expected) => {
    expect(resolveRedirect(visit({ browserLanguages, savedLanguage }))).toBe(expected)
  })

  it('carries the query and hash to the Korean page', () => {
    expect(resolveRedirect(visit({ search: '?utm_source=x', hash: '#start', browserLanguages: ['ko'] }))).toBe('./ko/?utm_source=x#start')
  })

  it('stays on English when it was just chosen, even if nothing can be saved', () => {
    expect(resolveRedirect(visit({ search: '?lang=en', browserLanguages: ['ko'] }))).toBeNull()
  })

  it.each([
    ['en', '?lang=ko', '#start', './ko/?lang=ko#start'],
    ['ko', '?lang=en&utm_source=x', '', '../?lang=en&utm_source=x'],
    ['ko', '?lang=ko', '', null],
    ['ko', '?lang=fr', '', null],
  ] as const)('on the %s page, %s%s goes to %j', (page, search, hash, expected) => {
    expect(resolveRedirect(visit({ page, search, hash }))).toBe(expected)
  })

  it('never leaves the Korean page because of the browser language', () => {
    expect(resolveRedirect(visit({ page: 'ko', savedLanguage: 'en' }))).toBeNull()
  })
})

describe('language of the way back from the demo', () => {
  it.each([
    ['?lang=ko', 'en', ['en-US'], 'ko'],
    ['?card=landing&lang=en', null, ['ko-KR'], 'en'],
    ['', 'ko', ['en-US'], 'ko'],
    ['', null, ['ko-KR'], 'ko'],
    ['?lang=fr', null, ['fr'], 'en'],
  ])('link %j, saved %j, browser %j gives %s', (search, savedLanguage, browserLanguages, expected) => {
    expect(demoLanguage({ search, savedLanguage, browserLanguages })).toBe(expected)
  })
})

describe('saved values', () => {
  it.each([['ko-KR', 'ko'], ['EN', 'en'], ['kok', null], ['', null], [null, null]])('reads language %j as %j', (value, expected) => {
    expect(parseLanguage(value)).toBe(expected)
  })

  it.each([['dark', 'dark'], ['light', 'light'], ['system', null], [null, null]])('reads theme %j as %j', (value, expected) => {
    expect(parseTheme(value)).toBe(expected)
  })
})
