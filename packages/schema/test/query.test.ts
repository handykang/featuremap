import { describe, expect, it } from 'vitest'
import { queryFeatureMap, routesMatch } from '../src/index.js'
import { makeCard, makeDocument, makeFlow } from './factories.js'

const doc = makeDocument({
  flows: [
    makeFlow({
      id: 'auth',
      title: 'Auth',
      cards: [
        makeCard({
          id: 'login',
          code: 'L1',
          title: 'Login',
          keywords: ['signin'],
          conditions: { who: ['guest'], when: 'signed out', ifBlocked: 'members go to /account' },
          agent: { routes: ['/login'], codeRefs: ['src/login.tsx'] },
          views: { web: { path: '/login' } },
        }),
        makeCard({
          id: 'admin-home',
          title: 'Admin home',
          conditions: { who: ['admin'] },
          agent: { routes: ['/admin'] },
        }),
      ],
      edges: [{ from: 'login', to: 'admin-home', label: 'Admin sign in' }],
    }),
    makeFlow({
      id: 'shop',
      title: 'Shop',
      cards: [
        makeCard({
          id: 'product',
          title: 'Product detail',
          conditions: { who: ['guest', 'admin'] },
          agent: { routes: ['/products/:id'] },
        }),
      ],
      edges: [],
    }),
  ],
})

const ids = (filters: Parameters<typeof queryFeatureMap>[1]) =>
  queryFeatureMap(doc, filters).matches.map((match) => match.id)

describe('queryFeatureMap', () => {
  it('returns every card without filters', () => {
    expect(ids({})).toEqual(['login', 'admin-home', 'product'])
  })

  it('filters by audience', () => {
    expect(ids({ who: 'guest' })).toEqual(['login', 'product'])
    expect(ids({ who: 'admin' })).toEqual(['admin-home', 'product'])
    expect(ids({ who: 'nobody' })).toEqual([])
  })

  it('filters by flow and by card id or code', () => {
    expect(ids({ flow: 'shop' })).toEqual(['product'])
    expect(ids({ card: 'login' })).toEqual(['login'])
    expect(ids({ card: 'L1' })).toEqual(['login'])
  })

  it('filters by route, matching param segments and ignoring query strings', () => {
    expect(ids({ route: '/login?next=/cart' })).toEqual(['login'])
    expect(ids({ route: '/products/42' })).toEqual(['product'])
    expect(ids({ route: '/products' })).toEqual([])
  })

  it('searches keywords case-insensitively across titles, keywords, conditions and code refs', () => {
    expect(ids({ keyword: 'SIGNIN' })).toEqual(['login'])
    expect(ids({ keyword: 'members go' })).toEqual(['login'])
    expect(ids({ keyword: 'login.tsx' })).toEqual(['login'])
  })

  it('combines filters with AND', () => {
    expect(ids({ who: 'admin', flow: 'shop' })).toEqual(['product'])
    expect(ids({ who: 'guest', keyword: 'detail' })).toEqual(['product'])
  })

  it('returns compact matches with links, routes and code refs but no empty fields', () => {
    const [login] = queryFeatureMap(doc, { card: 'login' }).matches
    expect(login).toEqual({
      flowId: 'auth',
      flowTitle: 'Auth',
      id: 'login',
      code: 'L1',
      title: 'Login',
      conditions: { who: ['guest'], when: 'signed out', ifBlocked: 'members go to /account' },
      agent: { routes: ['/login'], codeRefs: ['src/login.tsx'] },
      paths: { web: '/login' },
      to: [{ card: 'admin-home', label: 'Admin sign in' }],
    })
  })
})

describe('queryFeatureMap with a story', () => {
  const withStory = {
    ...doc,
    stories: [{ id: 'visit', title: 'Visit', steps: [{ card: 'product' }, { card: 'login', column: 'web' }, { card: 'product' }] }],
  }
  const stepsOf = (filters: Parameters<typeof queryFeatureMap>[1]) =>
    queryFeatureMap(withStory, filters).matches.map(({ id, step, column }) => [step, id, column])

  it('returns the cards in step order, a repeated card once per step', () => {
    expect(stepsOf({ story: 'visit' })).toEqual([
      [1, 'product', undefined],
      [2, 'login', 'web'],
      [3, 'product', undefined],
    ])
  })

  it('keeps the step numbers when another filter leaves steps out', () => {
    expect(stepsOf({ story: 'visit', flow: 'auth' })).toEqual([[2, 'login', 'web']])
  })

  it('finds nothing for an unknown story, like the other filters', () => {
    expect(stepsOf({ story: 'gone' })).toEqual([])
    expect(queryFeatureMap(doc, { story: 'visit' }).matches).toEqual([])
  })
})

describe('routesMatch', () => {
  it.each([
    ['/a/b', '/a/b/', true],
    ['/a/:id', '/a/7', true],
    ['/a/[slug]', '/a/hello', true],
    ['/a/b', '/a/c', false],
    ['/a', '/a/b', false],
  ])('%s vs %s -> %s', (a, b, expected) => {
    expect(routesMatch(a, b)).toBe(expected)
  })
})
