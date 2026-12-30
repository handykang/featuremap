import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { listOriginals, writeText, type Card, type FeatureMapDocument, type Locale, type Meta, type ShownCheck, type ShownChecks } from '@featuremap/schema/browser'
import { chromium, type Browser, type BrowserContextOptions, type Page } from 'playwright'
import { afterAll, beforeAll, it, type TestContext } from 'vitest'
import { startDevServer } from '../src/dev-server.js'
import { renderIndexHtml } from '../src/index-html.js'
import { resolveViewerDir } from '../src/viewer-dir.js'

type Language = Meta['lang']

const KOREAN_MAP = path.resolve(import.meta.dirname, '../../../tools/viewer-map/sample/featuremap.json')
const SITE = 'https://map.example.com'
const TYPES: Record<string, string> = { '.js': 'text/javascript', '.css': 'text/css' }
const SHOT = '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="100"><rect width="160" height="100" fill="#8ab"/></svg>'
const DESKTOP = { viewport: { width: 1440, height: 900 } }
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }

let browser: Browser
let viewerDir: string

beforeAll(async () => {
  viewerDir = await resolveViewerDir()
  browser = await chromium.launch({ channel: process.env.FEATUREMAP_E2E_CHANNEL })
})
afterAll(() => browser?.close())

const DRAWN_CARDS = ['login-form', 'login-error', 'login-social', 'product-list', 'product-detail', 'cart', 'payment', 'order-complete', 'admin-order-list']

const sayIn = (lang: Language) => (ko: string, en: string, ja: string) => ({ ko, en, ja })[lang]

function makeMap(lang: Language): FeatureMapDocument {
  const say = sayIn(lang)
  const cardOf = (id: string, index: number): Card => ({
    id,
    code: `A${index}`,
    title: say(`화면 ${index}`, `Screen ${index}`, `画面 ${index}`),
    position: { col: index % 5, row: Math.floor(index / 5) },
    lifecycle: { status: 'active' },
    views: { figma: {}, web: { path: '/shop' }, app: {}, picture: {} },
  })
  const drawn = DRAWN_CARDS.map(cardOf)
  const place = (id: string, changes: Partial<Card>) => Object.assign(drawn.find((card) => card.id === id)!, changes)
  place('login-error', { lifecycle: { status: 'deprecated' }, views: { figma: { node: '1:2' }, web: {}, app: null, picture: { image: 'gone.svg' } } })
  place('login-social', { lifecycle: { status: 'draft' } })
  const full: Card = {
    ...cardOf('full', 9),
    subtitle: say('모두 적은 화면', 'Everything filled in', 'すべて記入した画面'),
    conditions: {
      who: ['guest'],
      when: say('처음 왔을 때', 'On the first visit', '初めて来たとき'),
      where: say('위쪽 단추', 'The top button', '上のボタン'),
      what: say('이름을 적는다', 'Write a name', '名前を書く'),
      why: say('다시 찾으려고', 'To find it again', 'また見つけるため'),
      how: say('누른다', 'Press it', '押す'),
      ifBlocked: say('안내가 나온다', 'A notice appears', '案内が出る'),
    },
    views: {
      web: { image: 'shot.svg', checkedAt: '2020-01-02', shot: { build: '7', capturedAt: '2020-01-02', verification: 'verified' } },
      picture: { image: 'shot.svg', checkedAt: '2020-01-02', shot: { verification: 'rejected' } },
      app: { image: 'shot.svg', shot: { verification: 'unchecked' } },
    },
    agent: { routes: ['/shop'], codeRefs: ['src/shop.ts'] },
  }
  const flows = [
    {
      id: 'main',
      title: say('주문', 'Order', '注文'),
      group: say('가게', 'Shop', '店'),
      cards: [...drawn, full, { ...cardOf('note', 10), kind: 'guide' as const }],
      edges: [{ from: 'login-form', to: 'login-error', label: say('틀림', 'Wrong', '誤り') }, { from: 'full', to: 'cart' }],
    },
  ]
  const earlier = flows.map((flow) => ({
    ...flow,
    cards: [...flow.cards.filter(({ id }) => id !== 'payment').map((card) => (card.id === 'full' ? { ...card, conditions: { who: [] } } : card)), cardOf('old', 11)],
  }))
  return {
    schemaVersion: '1.0',
    meta: {
      name: say('모리 상점', 'Mori shop', 'もり商店'),
      lang,
      frame: 'desktop',
      currentVersion: '2.0.0',
      columns: [
        { key: 'web', label: say('웹 화면', 'Web page', 'ウェブ画面'), kind: 'web' },
        { key: 'figma', label: say('시안', 'Design', 'デザイン'), kind: 'figma' },
        { key: 'app', label: say('앱 화면', 'App page', 'アプリ画面'), kind: 'app', frame: 'phone' },
        { key: 'picture', label: say('그림', 'Picture', '画像'), kind: 'image' },
      ],
      audiences: { guest: { label: say('손님', 'Guest', '客') } },
      staleAfterDays: 30,
    },
    versions: [{ version: '1.0.0', releasedAt: '2020-01-01', snapshot: { flows: earlier } }, { version: '2.0.0' }],
    flows,
    stories: [{ id: 'tour', title: say('첫 주문', 'First order', '初めての注文'), steps: [{ card: 'login-form' }, { card: 'full' }, { card: 'cart' }] }],
    replays: [
      {
        id: 'watch',
        title: say('주문 보기', 'Watch an order', '注文を見る'),
        video: 'watch.webm',
        size: { width: 160, height: 100 },
        steps: [{ card: 'full', title: say('이름 적기', 'Write a name', '名前を書く'), startsAt: 0, endsAt: 2, action: { type: 'click', at: 1, x: 0.5, y: 0.5 } }],
      },
    ],
  }
}

function makeTranslatedMap(lang: Language): FeatureMapDocument {
  const source = makeMap(lang === 'en' ? 'ko' : 'en')
  const originals = [...listOriginals(source).values()]
  const translated = [...listOriginals(makeMap(lang)).values()]
  const locale: Locale = {}
  originals.forEach(({ path: place, kind }, index) => {
    if (kind === 'text') writeText(locale, place, translated[index]!.text)
  })
  return { ...source, locales: { [lang]: locale } }
}

function makeChecks(lang: Language): ShownChecks {
  const say = sayIn(lang)
  const ran = {
    given: say('장바구니가 참', 'The cart is full', 'カートに商品がある'),
    action: say('누른다', 'Press it', '押す'),
    expected: say('넘어간다', 'It moves on', '次へ進む'),
    actual: say('그대로다', 'It stays', 'そのまま'),
    reason: say('서버가 꺼짐', 'The server is off', 'サーバーが止まっている'),
    ranAt: '2020-01-02T03:04:05Z',
    build: '7',
    to: 'cart',
  }
  const check = (id: number, changes: Partial<ShownCheck>): ShownCheck => ({ ...ran, id: String(id), version: 2, verdict: 'passed', ...changes })
  const unknown = ['no-repository', 'no-commit', 'commit-not-found'] as const
  return {
    full: [
      check(1, { verdict: 'failed', freshness: { status: 'fresh' } }),
      check(2, { verdict: 'blocked', freshness: { status: 'stale', files: ['src/shop.ts'], fileCount: 3 } }),
      check(3, { verdict: 'unverified', earlierRun: { ...ran, scenarioVersion: 1, result: 'passed' } }),
      ...unknown.map((reason, index) => check(4 + index, { freshness: { status: 'unknown', reason } })),
      check(7, { freshness: { status: 'unknown', reason: 'no-code-refs', cards: ['cart'] } }),
      check(8, { freshness: { status: 'unknown', reason: 'unmatched-code-refs', cards: ['cart'] } }),
    ],
  }
}

interface Visit {
  language: Language
  screen: BrowserContextOptions
  isReader?: boolean
  isTranslated?: boolean
}

function collectWords() {
  const attributes = ['aria-label', 'aria-valuetext', 'aria-description', 'aria-roledescription', 'title', 'placeholder', 'alt']
  const seen = new Set<string>()
  const collect = () => {
    for (const element of document.querySelectorAll('title, body *')) {
      if (element.closest('script, style, pre')) continue
      for (const name of attributes) seen.add(element.getAttribute(name) ?? '')
      for (const node of element.childNodes) if (node instanceof Text) seen.add(node.data.trim())
    }
  }
  new MutationObserver(collect).observe(document, { subtree: true, childList: true, characterData: true, attributes: true })
  Object.assign(window, { readWords: () => (collect(), [...seen]) })
}

function keepCopiedText() {
  const { clipboard } = navigator
  const write = clipboard.writeText.bind(clipboard)
  clipboard.writeText = async (text) => {
    await write(text)
    Object.assign(window, { copiedText: text })
  }
}

async function open({ language, screen, isReader, isTranslated }: Visit, onTestFinished: TestContext['onTestFinished']) {
  const context = await browser.newContext({ ...screen, reducedMotion: 'reduce', permissions: ['clipboard-write'] })
  onTestFinished(() => context.close())
  context.setDefaultTimeout(10_000)
  const document = isTranslated ? makeTranslatedMap(language) : makeMap(language)
  const title = document.meta.name
  const indexHtml = renderIndexHtml(await readFile(path.join(viewerDir, 'index.html'), 'utf8'), { title, lang: document.meta.lang })
  await context.route('**/*', async (route) => {
    const { pathname } = new URL(route.request().url())
    if (pathname === '/') return route.fulfill({ contentType: 'text/html', body: indexHtml })
    if (pathname.endsWith('shot.svg')) return route.fulfill({ contentType: 'image/svg+xml', body: SHOT })
    const file = path.join(viewerDir, pathname)
    const body = await readFile(file).catch(() => null)
    return body ? route.fulfill({ contentType: TYPES[path.extname(file)], body }) : route.fulfill({ status: 404 })
  })
  const payload = { ok: true, document, assetBase: '/', title, ...(isReader ? { reader: { theme: 'light' } } : { checks: makeChecks(language) }) }
  await context.addInitScript((data) => Object.assign(window, { __FEATUREMAP_DATA__: data }), payload)
  await context.addInitScript(collectWords)
  await context.addInitScript(keepCopiedText)
  const page = await context.newPage()
  const words = new Set<string>()
  const keepWords = async () => {
    for (const word of await page.evaluate(() => (window as unknown as { readWords: () => string[] }).readWords())) words.add(word)
  }
  const visit = async (search: string, act: () => Promise<unknown> = async () => {}) => {
    const url = new URL(search, `${SITE}/`)
    if (isTranslated) url.searchParams.set('lang', language)
    await page.goto(url.href)
    await page.locator('[data-featuremap-viewer]').waitFor()
    await act()
    await keepWords()
  }
  return { page, words, visit }
}

const PROPER_NAMES = /(?<![A-Za-z])(?:featuremap|JSON|json|PNG|GIF|MP|Shift|MD|Git|Figma|Markdown|Apple|Google|Esc|Home|End|UTC|GMT|MB)(?![A-Za-z])/g
const FIELD_NAMES_AND_MAP_SOURCE = /^(?:routes|codeRefs|guards|testRefs|".*)$/
const PLACES_AND_FILES = /\S*[/@]\S*|\S+\.json\b|\bv\d[\d.]*|#SF-\d+/g

const HANGUL = /[가-힣ㄱ-ㅎ]/
const LATIN_WORD = /[A-Za-z]{2,}/

function listForeign(words: Iterable<string>, language: Language): string[] {
  if (language === 'en') return [...words].filter((word) => HANGUL.test(word))
  const isForeign = (word: string) => (language === 'ja' && HANGUL.test(word)) || LATIN_WORD.test(word.replace(PLACES_AND_FILES, '').replace(PROPER_NAMES, ''))
  return [...words].filter((word) => !FIELD_NAMES_AND_MAP_SOURCE.test(word) && isForeign(word))
}

async function hoverEverything(page: Page) {
  const dialog = page.getByRole('dialog')
  const place = (await dialog.isVisible()) ? dialog : page
  for (const target of await place.locator('button:visible, [data-canvas-node]:visible').all()) {
    await target.hover({ timeout: 500 }).catch(() => {})
    await page.waitForTimeout(80)
  }
}

const LANGUAGES = ['ko', 'en', 'ja'] as const

const LABEL = {
  ko: { search: '검색', sidebar: '사이드바 열기', markdown: '마크다운 복사', raw: '원본 JSON', earlier: /버전 1의 결과/, storyJson: '지도에 저장할 JSON 복사', inOrder: '순서대로', editArea: '영역 고치기', tour: '순서대로 보기' },
  en: { search: 'Search', sidebar: 'Open sidebar', markdown: 'Copy Markdown', raw: 'Raw JSON', earlier: /Result of version 1/, storyJson: 'Copy as JSON to save in the map', inOrder: 'In order', editArea: 'Adjust area', tour: 'Take the tour' },
  ja: { search: '検索', sidebar: 'サイドバーを開く', markdown: 'Markdownをコピー', raw: '元のJSON', earlier: /バージョン 1 の結果/, storyJson: 'マップに保存するJSONをコピー', inOrder: '順番に', editArea: '範囲を直す', tour: '順番に見る' },
}

const SCREENS = LANGUAGES.flatMap((language) =>
  ([['desktop', DESKTOP], ['phone', PHONE]] as const).map(([width, screen]) => ({ language, width, screen })),
)

it.concurrent.for(SCREENS)('keeps the $width viewer in one language: $language', async ({ language, width, screen }, { expect, onTestFinished }) => {
  const { page, words, visit } = await open({ language, screen }, onTestFinished)
  const label = LABEL[language]
  const press = (name: string | RegExp) => page.getByRole('button', { name, exact: true }).first().click()

  await visit('', async () => {
    if (width === 'phone') await press(label.sidebar)
  })
  for (const card of DRAWN_CARDS) await visit(`?view=list&card=${card}`)
  await visit('?view=list&diff=1.0.0')
  await visit('?card=full&diff=1.0.0', async () => {
    await press(label.earlier)
    await press(label.raw)
  })
  for (const search of ['?card=note', '?card=old&diff=1.0.0', '?card=payment&diff=1.0.0', '?column=picture', '?replay=watch', '?storyline=tour']) await visit(search)
  await visit('', async () => {
    await press(new RegExp(`^${label.search}`))
    await page.keyboard.type('zzz')
  })
  await visit('?story=full&story=cart', () => press(label.storyJson))

  expect(listForeign(words, language)).toEqual([])
})

it.concurrent.for(LANGUAGES)('keeps a storyline shown in order in one language: %s', async (language, { expect, onTestFinished }) => {
  const { page, words, visit } = await open({ language, screen: DESKTOP }, onTestFinished)
  const label = LABEL[language]
  await visit('?story=full&story=cart&storyview=1&diff=1.0.0', async () => {
    await page.getByRole('tab', { name: label.inOrder }).click()
    await page.getByText(/GIF .*MB/).waitFor()
  })
  await visit('?story=full&story=cart&storyview=1', async () => {
    await page.getByRole('tab', { name: label.inOrder }).click()
    await page.getByRole('button', { name: label.editArea }).click()
  })

  expect(listForeign(words, language)).toEqual([])
})

const PLACES_WITH_TIPS = LANGUAGES.flatMap((language) => ['', '?view=list&diff=1.0.0', '?card=full'].map((search) => ({ language, search })))

it.concurrent.for(PLACES_WITH_TIPS)('keeps every tip in one language: $language $search', async ({ language, search }, { expect, onTestFinished }) => {
  const { page, words, visit } = await open({ language, screen: DESKTOP }, onTestFinished)
  await visit(search, () => hoverEverything(page))

  expect(listForeign(words, language)).toEqual([])
})

it.concurrent('tells the browser the language of the map while it is being written', async ({ expect, onTestFinished }) => {
  const server = await startDevServer({ target: KOREAN_MAP, port: 0, portExplicit: true, host: '127.0.0.1' })
  onTestFinished(() => server.close())
  const page = await browser.newPage()
  onTestFinished(() => page.close())
  await page.goto(server.url)

  await expect.poll(() => page.locator('html').getAttribute('lang')).toBe('ko')
})

it.concurrent.for(SCREENS)('keeps the $width reader in one language: $language', async ({ language, screen }, { expect, onTestFinished }) => {
  const { page, words, visit } = await open({ language, screen, isReader: true }, onTestFinished)
  for (const search of ['?view=canvas', '?view=list', '?card=full', '?card=login-error', '?storyline=tour&card=full&step=2']) await visit(search)
  await visit('', () => page.getByRole('button', { name: LABEL[language].tour }).click())

  expect(listForeign(words, language)).toEqual([])
})

const PAGE_BEFORE_THE_MAP = ['Mori shop', '모리 상점', 'Loading…', '불러오는 중…']
const LANGUAGE_NAMES = ['한국어', 'English', '日本語']
const REMOVED_CARD_WITHOUT_TRANSLATION = ['Screen 11', '화면 11']
const IN_ITS_OWN_LANGUAGE = new Set([...PAGE_BEFORE_THE_MAP, ...LANGUAGE_NAMES, ...REMOVED_CARD_WITHOUT_TRANSLATION])

const TRANSLATED = [
  { language: 'ja', width: 'desktop', screen: DESKTOP, isReader: false },
  { language: 'en', width: 'desktop', screen: DESKTOP, isReader: false },
  { language: 'ko', width: 'phone', screen: PHONE, isReader: true },
] as const

it.concurrent.for(TRANSLATED)('leaves nothing of the default language in a full translation: $language, $width', async (visitor, { expect, onTestFinished }) => {
  const { words, visit } = await open({ ...visitor, isTranslated: true }, onTestFinished)
  for (const search of ['', '?view=list', '?card=full', '?card=old&diff=1.0.0', '?view=list&diff=1.0.0', '?column=picture', '?replay=watch', '?storyline=tour']) await visit(search)

  const translatable = [...words].filter((word) => !IN_ITS_OWN_LANGUAGE.has(word))
  expect(listForeign(translatable, visitor.language)).toEqual([])
})

it.concurrent.for(LANGUAGES)('copies a storyline in one language: %s', async (language, { expect, onTestFinished }) => {
  const { page, visit } = await open({ language, screen: DESKTOP }, onTestFinished)
  await visit('?story=full&story=cart&storyview=1&diff=1.0.0', () => page.getByRole('button', { name: LABEL[language].markdown }).click())
  const readCopiedText = () => page.evaluate(() => (window as unknown as { copiedText?: string }).copiedText ?? '')
  await expect.poll(readCopiedText).toContain('map.example.com')

  const lines = (await readCopiedText()).split('\n')
  const withoutMarkup = lines.map((line) => line.replace(/\]\([^)]*\)/g, ']').replace(/<img [^>]*alt="([^"]*)"[^>]*>/g, '$1').replace(/<[^>]*>/g, ' '))
  expect(listForeign(withoutMarkup, language)).toEqual([])
})
