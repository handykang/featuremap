import { describe, expect, it } from 'vitest'
import type { Card } from '@featuremap/schema'
import { run, type RunOptions } from '../src/run.js'
import { createFakeGithub, type RepoFiles } from './fake-github.js'

const REPOSITORY = 'acme/shop'
const BASE = 'ba5e0000aa'
const HEAD = 'bead0000bb'

const COLUMNS = [{ key: 'web', label: 'Web', kind: 'web' }]

function card(id: string, overrides: Partial<Card> = {}): Card {
  return { id, title: `${id} 화면`, views: { web: { path: `/${id}`, image: `shots/${id}.png`, checkedAt: '2026-01-01' } }, ...overrides }
}

function mapFiles(cards: Card[], images: RepoFiles = {}, meta: object = {}): RepoFiles {
  const config = {
    schemaVersion: '1.0',
    meta: { name: 'Shop', lang: 'ko', frame: 'desktop', currentVersion: '1.0.0', columns: COLUMNS, ...meta },
  }
  const shots = Object.fromEntries(cards.map(({ id }) => [`featuremap/shots/${id}.png`, `picture of ${id}`]))
  return {
    'package.json': '{}',
    'featuremap/featuremap.config.json': JSON.stringify(config),
    'featuremap/flows/main.json': JSON.stringify({ id: 'main', title: 'Main', cards, edges: [] }),
    ...shots,
    ...images,
  }
}

function setUp(baseFiles: RepoFiles, headFiles: RepoFiles) {
  const commits = { [BASE]: baseFiles, [HEAD]: headFiles }
  const github = createFakeGithub(commits, BASE)
  const comment = (overrides: Partial<RunOptions> = {}, headRepository = REPOSITORY, author = 'handy') =>
    run({
      eventName: 'pull_request',
      event: {
        pull_request: {
          number: 7,
          user: { login: author },
          head: { sha: HEAD, repo: { full_name: headRepository } },
          base: { ref: 'main', repo: { full_name: REPOSITORY } },
        },
      },
      mapPath: 'featuremap',
      token: 'token',
      apiUrl: 'https://api.github.com',
      serverUrl: 'https://github.com',
      fetch: github.fetch,
      ...overrides,
    })
  return { ...github, commits, comment }
}

const bodyOf = async (base: RepoFiles, head: RepoFiles) => {
  const { comment, comments } = setUp(base, head)
  await comment()
  return comments[0]?.body ?? ''
}
const rowsOf = (body: string) => body.split('\n').filter((line) => line.startsWith('| **'))

describe('PR comment', () => {
  it('shows added, changed and removed cards side by side with addresses fixed to a commit', async () => {
    const base = mapFiles([card('home'), card('cart'), card('old')])
    const head = mapFiles([card('home'), card('cart'), card('fresh')], { 'featuremap/shots/cart.png': 'new picture' })

    const rows = rowsOf(await bodyOf(base, head))

    const image = (sha: string, id: string, side: string) =>
      `<img src="https://github.com/acme/shop/blob/${sha}/featuremap/shots/${id}.png?raw=true" width="400" alt="${id} 화면 ${side}">`
    expect(rows).toEqual([
      `| **cart 화면**<br>변경 | ${image(BASE, 'cart', '전')} | ${image(HEAD, 'cart', '후')} |`,
      `| **fresh 화면**<br>추가 | 없던 화면 | ${image(HEAD, 'fresh', '후')} |`,
      `| **old 화면**<br>삭제 | ${image(BASE, 'old', '전')} | 지운 화면 |`,
    ])
  })

  it('keeps one comment across pushes', async () => {
    const { comment, commits, comments, writes } = setUp(mapFiles([card('home')]), mapFiles([card('home'), card('one')]))
    await comment()

    commits[HEAD] = mapFiles([card('home'), card('one'), card('two')])
    const second = await comment()
    const third = await comment()

    expect([second.status, third.status]).toEqual(['updated', 'already-up-to-date'])
    expect(writes()).toEqual(['POST', 'PATCH'])
    expect(rowsOf(comments[0]!.body!)).toHaveLength(2)
  })

  it('stays silent when no card changed', async () => {
    const { comment, writes } = setUp(mapFiles([card('home')]), { ...mapFiles([card('home')]), 'src/app.ts': 'new code' })

    expect(await comment()).toEqual({ status: 'nothing-to-say', reason: 'no card changed' })
    expect(writes()).toEqual([])
  })

  it('says there is no change once an earlier change is undone', async () => {
    const { comment, commits, comments } = setUp(mapFiles([card('home')]), mapFiles([card('home'), card('one')]))
    await comment()

    commits[HEAD] = mapFiles([card('home')])
    await comment()

    expect(comments).toHaveLength(1)
    expect(comments[0]!.body).toContain('### 바뀐 화면 없음')
  })

  it.each<[string, Parameters<typeof card>[1]]>([
    ['only the check date or canvas position moved', { position: { col: 3, row: 1 }, views: { web: { path: '/home', image: 'shots/home.png', checkedAt: '2026-12-26' } } }],
    ['only the cover column or how the screenshot was taken changed', { cover: 'web', views: { web: { path: '/home', image: 'shots/home.png', shot: { source: 'capture', build: '2' } } } }],
    ['the same picture got a new file name', { views: { web: { path: '/home', image: 'shots/copy.png' } } }],
  ])('does not call it a change when %s', async (_name, overrides) => {
    const head = mapFiles([card('home', overrides)], { 'featuremap/shots/copy.png': 'picture of home' })

    expect(await bodyOf(mapFiles([card('home')]), head)).toBe('')
  })

  it('lists cards whose text alone changed without repeating the same picture', async () => {
    const head = mapFiles([card('home', { title: '새 제목', conditions: { when: '처음' } })])

    const body = await bodyOf(mapFiles([card('home')]), head)

    expect(body).toContain('### 화면은 그대로, 설명만 바뀜')
    expect(body).toContain('- 새 제목: 제목·설명, 조건')
    expect(body).not.toContain('<img')
  })

  it('compares every column and names it when there are several', async () => {
    const meta = { columns: [...COLUMNS, { key: 'phone', label: 'Phone', kind: 'web', frame: 'mobile' }] }
    const both = card('home', { views: { web: { image: 'shots/home.png' }, phone: { image: 'shots/phone.png' } } })
    const base = mapFiles([both], { 'featuremap/shots/phone.png': 'before' }, meta)
    const head = mapFiles([both], { 'featuremap/shots/phone.png': 'after' }, meta)

    const rows = rowsOf(await bodyOf(base, head))

    expect(rows).toEqual([expect.stringMatching(/변경<br>Phone \| <img [^|]*width="220"/)])
  })

  it('treats a map that did not exist before as all new, and speaks the map language', async () => {
    const body = await bodyOf({ 'package.json': '{}' }, mapFiles([card('home')], {}, { lang: 'en' }))

    expect(body).toContain('### 1 changed screen')
    expect(body).toContain('New screen')
  })

  it('reads a single-file map at the repository root', async () => {
    const single = (cards: Card[]) => ({
      'map.json': JSON.stringify({
        schemaVersion: '1.0',
        meta: { name: 'Shop', frame: 'desktop', currentVersion: '1.0.0', columns: COLUMNS },
        flows: [{ id: 'main', title: 'Main', cards }],
      }),
      'shots/home.png': 'picture',
    })
    const { comment, comments } = setUp(single([]), single([card('home')]))

    await comment({ mapPath: './map.json' })

    expect(comments[0]!.body).toContain(`/blob/${HEAD}/shots/home.png?raw=true`)
  })
})

describe('untrusted pull requests', () => {
  it.each([
    ['a fork', 'stranger/shop', 'stranger'],
    ['a deleted fork', '', 'stranger'],
    ['Dependabot', REPOSITORY, 'dependabot[bot]'],
  ])('writes nothing to GitHub for %s but returns the text for the job summary', async (_name, repository, author) => {
    const { comment, writes } = setUp(mapFiles([]), mapFiles([card('home')]))

    const result = await comment({}, repository, author)

    expect(result).toMatchObject({ status: 'read-only', body: expect.stringContaining('home 화면') })
    expect(writes()).toEqual([])
  })

  it.each(['pull_request_target', 'push', 'workflow_run'])('refuses to run on %s', async (eventName) => {
    const { comment } = setUp(mapFiles([]), mapFiles([]))

    await expect(comment({ eventName })).rejects.toThrow(/run this action on "pull_request"/)
  })

  it('does not let card text mention people, add HTML or break the table', async () => {
    const title = '@octocat | </td><img src=x onerror=y> #1\n| **fake** | GH-2'
    const row = rowsOf(await bodyOf(mapFiles([]), mapFiles([card('home', { title })])))[0]!

    expect(row).not.toMatch(/@o|(?<!&)#1|GH-2|<\/td>|<img src=x/)
    expect(row.replace(/<img [^>]*>/, '').replaceAll('\\|', '').split('|')).toHaveLength(5)
  })

  it('encodes image names instead of trusting them', async () => {
    const image = 'shots/a"><script>&?#`|.png'
    const files = { [`featuremap/${image}`]: 'picture' }
    const [row] = rowsOf(await bodyOf(mapFiles([]), mapFiles([card('home', { views: { web: { image } } })], files)))

    expect(row).toContain('/featuremap/shots/a%22%3E%3Cscript%3E%26%3F%23%60%7C.png?raw=true"')
  })

  it.each([
    ['https://tracker.example/pixel.png', '바깥 주소의 그림이라 표시하지 않음'],
    ['//tracker.example/pixel.png', '바깥 주소의 그림이라 표시하지 않음'],
    ['../package.json', '그림 파일 없음'],
    ['shots/link.png', '그림 파일 없음'],
  ])('does not show %s', async (image, message) => {
    const files = { 'featuremap/shots/link.png': { symlinkTo: '/etc/passwd' } }
    const body = await bodyOf(mapFiles([]), mapFiles([card('home', { views: { web: { image } } })], files))

    expect(body).toContain(message)
    expect(body).not.toContain('<img')
  })

  it('does not follow a symlink that stands in for a flow file', async () => {
    const files = { 'featuremap/flows/secret.json': { symlinkTo: '/etc/passwd' } }

    expect(await bodyOf(mapFiles([]), mapFiles([card('home')], files))).toContain('바뀐 화면 1개')
  })

  it('never writes a file whose name would leave the folder on Windows', async () => {
    const files = { 'featuremap/flows/..\\..\\escape.json': '{ broken' }

    expect(await bodyOf(mapFiles([]), mapFiles([card('home')], files))).toContain('바뀐 화면 1개')
  })

  it('ignores a look-alike comment written by a person', async () => {
    const { comment, comments } = setUp(mapFiles([]), mapFiles([card('home')]))
    await comment()
    comments[0]!.user = { type: 'User' }

    expect((await comment()).status).toBe('created')
    expect(comments).toHaveLength(2)
  })

  it('stays within the GitHub comment limit', async () => {
    const cards = Array.from({ length: 600 }, (_, index) => card(`card${index}`, { title: '가'.repeat(500) }))

    const body = await bodyOf(mapFiles([]), mapFiles(cards))

    expect(body.length).toBeLessThan(65_536)
    expect(body).toMatch(/너무 길어서 \d+개는 줄였습니다/)
  })
})

describe('problems', () => {
  it('fails with the reason when the map in the pull request is broken', async () => {
    const head = { ...mapFiles([card('home')]), 'featuremap/flows/main.json': '{ broken' }

    await expect(setUp(mapFiles([]), head).comment()).rejects.toThrow(/map on the pull request is not valid: .*invalid JSON/)
  })

  it('does not block the pull request that repairs a broken base', async () => {
    const base = { ...mapFiles([card('home')]), 'featuremap/flows/main.json': '{ broken' }

    expect(await setUp(base, mapFiles([card('home')])).comment()).toMatchObject({ status: 'nothing-to-say' })
  })

  it('explains a missing permission', async () => {
    const { comment, denyWrites } = setUp(mapFiles([]), mapFiles([card('home')]))
    denyWrites()

    await expect(comment()).rejects.toThrow(/pull-requests: write/)
  })

  it.each(['../other', ''])('rejects the path "%s"', async (mapPath) => {
    await expect(setUp({}, {}).comment({ mapPath })).rejects.toThrow(/path must/)
  })
})
