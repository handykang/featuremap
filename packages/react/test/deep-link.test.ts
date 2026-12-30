import path from 'node:path'
import { loadFeatureMap } from '@featuremap/schema'
import { beforeAll, describe, expect, it } from 'vitest'
import type { FeatureMapDocument } from '@featuremap/schema/browser'
import { applyViewerLink, isSameLinkState, parseViewerLink, toViewerDefaults, type ViewerLinkState } from '../src/model/deep-link'

let doc: FeatureMapDocument

beforeAll(async () => {
  doc = { ...(await loadFeatureMap(path.resolve(process.cwd(), 'examples/multi-file'))), locales: undefined }
})

const base = 'https://example.com/app/?dataset=shopfront'

function stateOf(overrides: Partial<ViewerLinkState> = {}): ViewerLinkState {
  return { flowId: 'all', cardId: null, view: 'canvas', version: doc.meta.currentVersion, diffBase: null, ...overrides }
}

const openedWithoutView = (overrides: Partial<ViewerLinkState> = {}) => stateOf({ viewInAddress: 'absent', ...overrides })

describe('parseViewerLink', () => {
  it('restores flow, card, view, version and diff from the query', () => {
    const state = parseViewerLink('?flow=login&card=login-form&view=list&v=1.1.0&diff=1.0.0', doc)

    expect(state).toEqual({ flowId: 'login', cardId: 'login-form', view: 'list', version: '1.1.0', diffBase: '1.0.0' })
  })

  it('falls back to defaults for an empty query', () => {
    expect(parseViewerLink('', doc)).toEqual(openedWithoutView())
  })

  it.each([
    ['unknown flow', '?flow=nope', { flowId: 'all' }],
    ['unknown card', '?card=nope', { cardId: null }],
    ['unknown version', '?v=9.9.9', { version: '1.2.0' }],
    ['unknown view', '?view=grid', { view: 'canvas' }],
    ['unknown diff base', '?diff=9.9.9', { diffBase: null }],
    ['diff equal to the target version', '?v=1.1.0&diff=1.1.0', { diffBase: null }],
    ['diff off marker', '?diff=off', { diffBase: null }],
  ])('ignores %s', (_label, search, expected) => {
    expect(parseViewerLink(search, doc)).toMatchObject(expected)
  })

  it('accepts the legacy diff=1&version=&base= form', () => {
    const state = parseViewerLink('?diff=1&version=1.1.0&base=1.0.0', doc)

    expect(state).toMatchObject({ version: '1.1.0', diffBase: '1.0.0' })
  })

  it('picks the default base for diff=true', () => {
    expect(parseViewerLink('?diff=true', doc).diffBase).not.toBeNull()
  })
})

describe('applyViewerLink', () => {
  it('omits default values', () => {
    expect(applyViewerLink(base, stateOf(), doc)).toBe(base)
  })

  it('writes non-default state and keeps unrelated params', () => {
    const url = new URL(
      applyViewerLink(`${base}&theme=dark`, stateOf({ flowId: 'login', cardId: 'login-form', view: 'list', version: '1.1.0', diffBase: '1.0.0' }), doc),
    )

    expect(Object.fromEntries(url.searchParams)).toEqual({
      dataset: 'shopfront',
      theme: 'dark',
      flow: 'login',
      card: 'login-form',
      view: 'list',
      v: '1.1.0',
      diff: '1.0.0',
    })
  })

  it('removes stale params and legacy keys', () => {
    const url = new URL(applyViewerLink(`${base}&card=x&version=1.0.0&base=1.0.0&diff=1`, stateOf(), doc))

    expect([...url.searchParams.keys()]).toEqual(['dataset'])
  })

  it('writes diff=off only when asked', () => {
    expect(applyViewerLink(base, stateOf(), doc, { keepExplicitDiffOff: true })).toContain('diff=off')
  })

  it('round-trips through parseViewerLink', () => {
    const state = stateOf({ flowId: 'checkout', cardId: 'cart', view: 'list', version: '1.1.0', diffBase: '1.0.0' })

    const restored = parseViewerLink(new URL(applyViewerLink(base, state, doc)).search, doc)

    expect(restored).toEqual(state)
  })
})

describe('the chosen column', () => {
  it('travels in the link and leaves it when the choice is automatic again', () => {
    const columnKey = doc.meta.columns.at(-1)!.key
    const url = applyViewerLink(base, stateOf({ columnKey }), doc)

    expect(new URL(url).searchParams.get('column')).toBe(columnKey)
    expect(parseViewerLink(new URL(url).search, doc)).toEqual(openedWithoutView({ columnKey }))
    expect(toViewerDefaults(stateOf({ columnKey })).defaultColumnKey).toBe(columnKey)
    expect(applyViewerLink(url, stateOf(), doc)).toBe(base)
  })

  it('is ignored when the map has no such column', () => {
    expect(parseViewerLink('?column=nope', doc)).toEqual(openedWithoutView())
  })

  it('makes two link states different', () => {
    expect(isSameLinkState(stateOf({ columnKey: 'web' }), stateOf())).toBe(false)
    expect(isSameLinkState(stateOf({ columnKey: null }), stateOf())).toBe(true)
  })
})

describe('toViewerDefaults', () => {
  it('enables diff only when a base exists', () => {
    expect(toViewerDefaults(stateOf()).defaultDiffEnabled).toBe(false)
    expect(toViewerDefaults(stateOf({ diffBase: '1.0.0' }))).toMatchObject({ defaultDiffEnabled: true, defaultBaseVersion: '1.0.0' })
  })
})

describe('a page that starts with the list', () => {
  const options = { defaultView: 'list' } as const
  const withReplay = (): FeatureMapDocument => ({ ...doc, replays: [{ id: 'buy', title: 'Buy', video: 'buy.webm', size: { width: 1, height: 1 }, steps: [] }] })

  it.each([
    ['', 'list'],
    ['?card=login-form', 'list'],
    ['?view=canvas', 'canvas'],
    ['?replay=buy', 'canvas'],
  ])('opens %j as %s', (search, view) => {
    expect(parseViewerLink(search, withReplay(), options).view).toBe(view)
  })

  it.each([
    [{ view: 'list' }, null],
    [{ view: 'canvas' }, 'canvas'],
    [{ view: 'canvas', replayId: 'buy' }, null],
  ] as const)('writes the view of %j as %j', (state, view) => {
    expect(new URL(applyViewerLink(base, stateOf(state), withReplay(), options)).searchParams.get('view')).toBe(view)
  })
})

describe('a saved storyline', () => {
  const story = { id: 'try', title: 'Try', steps: [{ card: 'login-form' }, { card: 'login-error' }, { card: 'login-form' }] }
  const withStory = (): FeatureMapDocument => ({ ...doc, stories: [story] })

  it('travels with the original card, its step and the open preview', () => {
    const state = stateOf({ cardId: 'login-form', storylineId: 'try', storylineStep: 3, isStorylineOpen: true })
    const url = new URL(applyViewerLink(base, state, withStory()))

    expect(url.searchParams.get('card')).toBe('login-form')
    expect(parseViewerLink(url.search, withStory())).toEqual({ ...state, viewInAddress: 'absent' })
    expect(toViewerDefaults(state)).toMatchObject({ defaultStorylineId: 'try', defaultStorylineStep: 3, defaultStorylineOpen: true })
  })

  it('stands next to picked cards without changing their address', () => {
    const search = '?story=login-form&story=login-error&storyview=1'

    expect(parseViewerLink(search, withStory())).toEqual(parseViewerLink(search, doc))
    expect(parseViewerLink(`${search}&storyline=try`, withStory())).toMatchObject({
      story: ['login-form', 'login-error'],
      isStoryOpen: true,
      storylineId: 'try',
    })
  })

  it.each([
    ['a storyline the map does not have', '?storyline=gone&step=1&card=login-form', { storylineId: undefined, storylineStep: undefined }],
    ['a step of another card', '?storyline=try&step=2&card=login-form', { storylineId: 'try', storylineStep: undefined }],
    ['a step that is not a number', '?storyline=try&step=x&card=login-form', { storylineId: 'try', storylineStep: undefined }],
    ['a flow next to a storyline', '?storyline=try&flow=login', { storylineId: 'try', flowId: 'all' }],
  ])('ignores %s', (_, search, expected) => {
    const { storylineId, storylineStep, flowId } = parseViewerLink(search, withStory())

    expect({ storylineId, storylineStep, flowId }).toMatchObject(expected)
  })

  it.each([{ storylineId: 'try' }, { storylineStep: 2 }, { isStorylineOpen: true }])('makes two link states different: %o', (change) => {
    expect(isSameLinkState(stateOf(), stateOf(change))).toBe(false)
  })
})

describe('the language of a translated map', () => {
  const translated = (): FeatureMapDocument => ({ ...doc, locales: { ko: { meta: { name: '쇼프런트' } } } })

  it.each([
    ['?lang=ko', null, 'ko'],
    ['?lang=en', 'ko', 'en'],
    ['', 'ko', 'ko'],
    ['', null, 'en'],
    ['?lang=ja', null, 'en'],
    ['?lang=ja', 'ko', 'ko'],
  ])('link %j with saved %j opens in %s', (search, savedLanguage, language) => {
    expect(parseViewerLink(search, translated(), { savedLanguage }).language).toBe(language)
  })

  it('travels in the link and reaches the viewer', () => {
    const state = stateOf({ language: 'ko' })

    const url = new URL(applyViewerLink(`${base}&lang=en`, state, translated()))

    expect(url.searchParams.getAll('lang')).toEqual(['ko'])
    expect(toViewerDefaults(state)).toMatchObject({ language: 'ko' })
    expect(isSameLinkState(state, { ...state, language: 'en' })).toBe(false)
  })

  it('leaves the lang of a page alone when the map has one language', () => {
    expect(parseViewerLink('?lang=ko', doc, { savedLanguage: 'ko' })).toEqual(openedWithoutView())
    expect(new URL(applyViewerLink(`${base}&lang=ko`, stateOf(), doc)).searchParams.get('lang')).toBe('ko')
  })
})

describe('the way of viewing in an address', () => {
  it.each([
    ['no view', '', undefined, true],
    ['a list view', '?view=list', undefined, undefined],
    ['a canvas view', '?view=canvas', undefined, undefined],
    ['a view the page chose', '', 'list' as const, undefined],
  ])('with %s decides whether the saved opening view applies', (_, search, defaultView, opensInSavedView) => {
    expect(toViewerDefaults(parseViewerLink(search, doc, { defaultView })).opensInSavedView).toBe(opensInSavedView)
  })

  it('is written even when it is the usual one once the state asks for it', () => {
    expect(new URL(applyViewerLink(base, stateOf({ viewInAddress: 'always' }), doc)).searchParams.get('view')).toBe('canvas')
  })
})
