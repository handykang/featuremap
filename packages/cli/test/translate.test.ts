import { cp, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { withMapLock } from '../src/capture/map-lock.js'
import { run } from '../src/cli.js'
import { makeIo } from './git-workspace.js'

const EXAMPLE = path.resolve(import.meta.dirname, '../../../examples/multi-file')
const FLOW = 'flows/01-login.json'
const KOREAN = 'locales/ko/01-login.json'

interface LocaleJson {
  cards: Record<string, { title?: string; keywords?: string[]; conditions?: Record<string, string> }>
  flows: Record<string, { title?: string; edges?: Record<string, Record<string, Record<string, string>>> }>
  source: Record<string, { text: string; fingerprint: string; previous?: string }>
}

let folder: string

beforeEach(async () => {
  folder = await mkdtemp(path.join(os.tmpdir(), 'featuremap-translate-'))
  for (const part of ['featuremap.config.json', 'flows', 'versions']) await cp(path.join(EXAMPLE, part), path.join(folder, part), { recursive: true })
})

async function cli(command: string, target: string, ...options: string[]) {
  const { output, io } = makeIo(folder)
  const code = await run([command, path.join(folder, target), ...options], io)
  return { code, ...output }
}

const read = async <T = LocaleJson>(file = KOREAN) => JSON.parse(await readFile(path.join(folder, file), 'utf8')) as T
async function edit<T = LocaleJson>(change: (content: T) => void, file = KOREAN) {
  const content = await read<T>(file)
  change(content)
  await writeFile(path.join(folder, file), JSON.stringify(content, null, 2))
}
const statusOf = async () => (JSON.parse((await cli('validate', '.', '--json')).stdout) as { translations: Record<string, { translated: number; texts: number; missing: unknown[]; changed: unknown[]; unrecorded: unknown[] }> }).translations.ko!
type FlowWithViews = { cards: Array<{ views?: object }> }
type FlowJson = { cards: Array<{ id: string; title: string; subtitle?: string }>; edges: Array<{ label: string }> }

describe('featuremap translate', () => {
  it('makes one file for each flow with blank texts, and the originals to read', async () => {
    const { code, stdout } = await cli('translate', '.', '--lang', 'ko')

    const file = await read()
    expect(code).toBe(0)
    expect(stdout).toContain(`saved ${KOREAN}`)
    expect(file.cards['login-form']).toMatchObject({ title: '', keywords: [], conditions: { why: '' } })
    expect(file.source['cards.login-form.title']).toMatchObject({ text: 'Login form', fingerprint: expect.stringMatching(/^[0-9a-f]{12}$/) })
    expect(file.flows.login?.edges).toEqual({ 'login-form': { 'login-error': { 'Wrong password': '' }, 'login-social': { 'Use a social account': '' } } })
  })

  it('tells how to show screenshots of the language, until every image has its own or is the same', async () => {
    await edit<FlowWithViews>((flow) => {
      flow.cards[0]!.views = { web: { image: 'a.webp' } }
      flow.cards[1]!.views = { web: { image: 'b.webp' } }
    }, FLOW)
    const lineOf = async () => (await cli('translate', '.', '--lang', 'ko')).stdout.split('\n').find((line) => line.includes('images'))

    const first = await lineOf()
    await edit<{ cards: Record<string, { views?: object }> }>((locale) => {
      locale.cards['product-detail'] = { views: { web: { sameAsDefault: true } } }
      locale.cards['login-form']!.views = { web: { image: 'ko/a.webp' } }
      locale.cards['login-error']!.views = { web: { sameAsDefault: true } }
    })

    expect(first).toMatch(/3 of 3 images are still the en ones\. To show ko screenshots, run featuremap capture <path> --lang ko/)
    expect(await lineOf()).toBeUndefined()
  })

  it('asks for the rules of a screen, but not for function names, routes and code', async () => {
    await edit<{ cards: Array<{ agent?: object }> }>((flow) => {
      flow.cards[1]!.agent = { routes: ['/login'], codeRefs: ['src/login.ts'], guards: ['Signed-out visitors only', 'requireGuest'] }
    }, FLOW)

    await cli('translate', '.', '--lang', 'ko')

    const { cards } = await read<{ cards: Record<string, { agent?: object }> }>()
    expect(cards['login-form']).not.toHaveProperty('agent')
    expect(cards['login-error']!.agent).toEqual({ guards: [] })
    expect((await statusOf()).missing).toContainEqual({ item: 'cards.login-error.agent.guards', file: KOREAN })
  })

  it('keeps track of function names that someone did translate', async () => {
    await cli('translate', '.', '--lang', 'ko')
    await edit<{ cards: Record<string, { agent?: object }> }>((locale) => {
      locale.cards['login-form']!.agent = { guards: ['로그인한 사람은 홈으로'] }
    })
    await cli('translate', '.')
    await edit<{ cards: Array<{ agent?: { guards: string[] } }> }>((flow) => {
      flow.cards[0]!.agent!.guards = ['redirectMembers']
    }, FLOW)

    expect((await cli('validate', '.')).stderr).toMatch(/changed after they were translated:\n.*cards\.login-form\.agent\.guards/)
  })

  it('waits for a capture that is writing the same file', async () => {
    await cli('translate', '.', '--lang', 'ko')
    const flow = await read<{ cards: Array<{ title: string }> }>(FLOW)
    flow.cards[0]!.title = 'Changed'
    await writeFile(path.join(folder, FLOW), JSON.stringify(flow))
    const before = await readFile(path.join(folder, KOREAN), 'utf8')

    const { running, whileLocked } = await withMapLock(path.join(folder, 'featuremap.config.json'), async () => {
      const running = cli('translate', '.')
      await new Promise((resolve) => setTimeout(resolve, 300))
      return { running, whileLocked: await readFile(path.join(folder, KOREAN), 'utf8') }
    })
    await running

    expect(whileLocked).toBe(before)
    expect(await readFile(path.join(folder, KOREAN), 'utf8')).toContain('Changed')
  })

  it('counts a blank template as nothing translated', async () => {
    await cli('translate', '.', '--lang', 'ko')

    const { translated, texts, missing } = await statusOf()

    expect(translated).toBe(0)
    expect(missing).toHaveLength(texts)
    expect(missing).toContainEqual({ item: 'cards.login-form.title', file: KOREAN })
  })

  it('keeps every translation as written when it runs again, and adds only what is new', async () => {
    await cli('translate', '.', '--lang', 'ko')
    await edit((locale) => {
      locale.cards['login-form']!.title = '로그인 양식'
    })
    await edit<FlowJson>((flow) => flow.cards.push({ id: 'login-help', title: 'Login help' }), FLOW)

    const { stdout } = await cli('translate', '.')

    const { cards } = await read()
    expect(stdout).toContain('✓ ko: 1 new texts')
    expect(cards['login-form']?.title).toBe('로그인 양식')
    expect(cards['login-help']).toEqual({ title: '' })
  })

  it('writes nothing when nothing changed', async () => {
    await cli('translate', '.', '--lang', 'ko')
    const before = await readFile(path.join(folder, KOREAN), 'utf8')

    const { stdout } = await cli('translate', '.')

    expect(stdout).not.toContain('saved')
    expect(await readFile(path.join(folder, KOREAN), 'utf8')).toBe(before)
  })

  it('tells that an original changed until the translation is reviewed', async () => {
    await cli('translate', '.', '--lang', 'ko')
    await edit((locale) => {
      locale.cards['login-form']!.title = '로그인 양식'
    })
    await edit<FlowJson>((flow) => {
      flow.cards[0]!.title = 'Sign-in form'
    }, FLOW)
    const changed = [{ item: 'cards.login-form.title', file: KOREAN }]
    expect((await statusOf()).changed).toEqual(changed)

    await cli('translate', '.')
    expect((await statusOf()).changed).toEqual(changed)
    expect((await read()).source['cards.login-form.title']).toMatchObject({ text: 'Sign-in form', previous: 'Login form' })

    await cli('translate', '.', '--lang', 'ko', '--reviewed', 'cards.login-form')
    expect((await statusOf()).changed).toEqual([])
    expect((await read()).cards['login-form']?.title).toBe('로그인 양식')
  })

  it('keeps the translation of a renamed line and asks for a new one', async () => {
    await cli('translate', '.', '--lang', 'ko')
    await edit((locale) => {
      locale.flows.login!.edges!['login-form']!['login-error']!['Wrong password'] = '비밀번호 틀림'
    })
    await edit<FlowJson>((flow) => {
      flow.edges[0]!.label = 'Rejected'
    }, FLOW)

    await cli('translate', '.')

    expect((await read()).flows.login?.edges?.['login-form']?.['login-error']).toEqual({ 'Wrong password': '비밀번호 틀림', Rejected: '' })
    expect((await statusOf()).changed).toEqual([{ item: "flows.login.edges.login-form.login-error['Wrong password']", file: KOREAN }])
  })

  it('removes a blank text whose card is gone, but only reports a translation of it', async () => {
    await cli('translate', '.', '--lang', 'ko')
    await edit((locale) => {
      locale.cards['login-error']!.title = '로그인 실패'
    })
    await edit<FlowJson>((flow) => {
      flow.cards = flow.cards.slice(0, 1)
      flow.edges = []
    }, FLOW)

    const { stderr } = await cli('translate', '.')

    const { cards } = await read()
    expect(Object.keys(cards)).toEqual(['login-form', 'login-error'])
    expect(cards['login-error']).toEqual({ title: '로그인 실패' })
    expect(stderr).toContain(`${KOREAN}: cards.login-error — card "login-error" does not exist in any flow`)
    expect(await cli('validate', '.')).toMatchObject({ code: 1, stderr: expect.stringContaining(`${KOREAN}: cards.login-error`) })
  })

  it('records the original of a translation that was written by hand', async () => {
    await cli('translate', '.', '--lang', 'ko')
    await edit<Partial<LocaleJson>>((locale) => {
      delete locale.source
      locale.cards!['login-form']!.title = '로그인 양식'
    })
    expect((await statusOf()).unrecorded).toHaveLength(1)

    await cli('translate', '.')

    expect((await statusOf()).unrecorded).toEqual([])
  })

  it.each([
    { split: 'a blank text', first: { cards: { 'login-form': { title: '' } } } },
    { split: 'an older record', first: { source: { 'cards.login-form.title': { text: 'Old form', fingerprint: '000000000000' } } } },
  ])('keeps asking about a changed original until it is reviewed, with $split of it in another file', async ({ first }) => {
    await cli('translate', '.', '--lang', 'ko')
    await edit((locale) => {
      locale.cards['login-form']!.title = '로그인 양식'
      locale.source['cards.login-form.title'] = { text: 'Old form', fingerprint: '000000000000' }
    })
    await writeFile(path.join(folder, 'locales/ko/00-first.json'), JSON.stringify(first))

    await cli('translate', '.')
    const beforeReview = (await statusOf()).changed
    await cli('translate', '.', '--lang', 'ko', '--reviewed', 'cards.login-form.title')

    expect(beforeReview).toHaveLength(1)
    expect((await statusOf()).changed).toEqual([])
  })

  it('keeps the translations of a map of one file inside it', async () => {
    const map = { schemaVersion: '1.0', meta: { name: 'Shop', frame: 'desktop', currentVersion: '1', columns: [{ key: 'web', label: 'Web', kind: 'web' }] }, flows: [{ id: 'f', title: 'Flow', cards: [{ id: 'c', title: 'Card' }] }] }
    await mkdir(path.join(folder, 'single'))
    await writeFile(path.join(folder, 'single/map.json'), JSON.stringify(map))

    expect(await cli('translate', 'single/map.json', '--lang', 'ja', '--lang', 'ko')).toMatchObject({ code: 0, stderr: '' })

    expect(await read<object>('single/map.json')).toMatchObject({ ...map, locales: { ja: { meta: { name: '' }, cards: { c: { title: '' } } }, ko: { flows: { f: { title: '' } } } } })
    expect((await cli('validate', 'single/map.json')).code).toBe(0)
  })

  it.each([
    [['--lang', 'fr'], /--lang must be one of ko, en, ja/],
    [['--lang', 'en'], /default language/],
    [[], /choose the language to start with --lang ko or --lang ja/],
    [['--lang', 'ko', '--reviewed', 'cards.gone'], /names no translated text/],
  ])('refuses %j', async (options, message) => {
    expect(await cli('translate', '.', ...options)).toMatchObject({ code: 1, stderr: expect.stringMatching(message) })
  })
})

describe('validate with translations', () => {
  it('counts each language first and shortens a long list', async () => {
    await cli('translate', '.', '--lang', 'ko', '--lang', 'ja')

    const { code, stdout, stderr } = await cli('validate', '.')

    expect(code).toBe(0)
    expect(stdout).toMatch(/translations ko: 0 of \d+ texts translated; \d+ missing\ntranslations ja: 0 of/)
    expect(stderr).toMatch(/! ko: these have no translation[^!]*and \d+ more/)
    expect(stderr.split('\n').length).toBeLessThan(50)
  })

  it('says nothing about languages when the map has no translations', async () => {
    const { stdout, stderr } = await cli('validate', '.')

    expect(stdout + stderr).not.toContain('translation')
  })
})

describe('commands that print text', () => {
  beforeEach(async () => {
    await cli('translate', '.', '--lang', 'ko')
    await edit((locale) => {
      locale.cards['login-form']!.title = '로그인 양식'
      locale.cards['login-social']!.title = '소셜 로그인'
      locale.flows.login!.edges!['login-form']!['login-error']!['Wrong password'] = '비밀번호 틀림'
    })
  })

  it('searches and prints a query in the chosen language, with the default text for the rest', async () => {
    const { stdout } = await cli('query', '.', '--lang', 'ko', '--keyword', '로그인 양식', '--format', 'md')

    expect(stdout).toContain('## 로그인 양식 (`login-form`) — Login')
    expect(stdout).toContain('login-error ("비밀번호 틀림")')
  })

  it('finds the same changes in every language', async () => {
    const [english, korean] = [await cli('diff', '.', '--from', '1.0.0', '--to', 'current'), await cli('diff', '.', '--from', '1.0.0', '--to', 'current', '--lang', 'ko')]

    expect(korean.stdout).toContain('**added** `login-social` 소셜 로그인')
    expect(korean.stdout.split('\n').slice(0, 6)).toEqual(english.stdout.split('\n').slice(0, 6))
  })

  it.each(['query', 'diff'])('refuses a language that the map does not have: %s', async (command) => {
    const versions = command === 'diff' ? ['--from', '1.0.0', '--to', 'current'] : []

    expect(await cli(command, '.', ...versions, '--lang', 'ja')).toMatchObject({ code: 1, stderr: expect.stringContaining('this map has no "ja" (it has en, ko)') })
  })
})
