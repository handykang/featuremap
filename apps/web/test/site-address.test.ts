// @vitest-environment jsdom
import { access, readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const SITE = 'https://featuremap.handykang.com/'
const PAGES = [
  { file: 'index.html', address: SITE },
  { file: 'ko/index.html', address: `${SITE}ko/` },
  { file: 'demo/index.html', address: `${SITE}demo/` },
]

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const pathOf = (relative: string) => path.join(appRoot, relative)
const read = (relative: string) => readFile(pathOf(relative), 'utf8')
const parse = async (file: string) => new DOMParser().parseFromString(await read(file), 'text/html')
const attribute = (page: Document, selector: string, name: string) => page.querySelector(selector)?.getAttribute(name)

describe('public addresses', () => {
  it.each(PAGES)('$file names $address as its own address', async ({ file, address }) => {
    const page = await parse(file)
    expect(attribute(page, 'link[rel="canonical"]', 'href')).toBe(address)
    expect(attribute(page, 'meta[property="og:url"]', 'content')).toBe(address)
  })

  it.each(PAGES)('$file shares an image that is on the site', async ({ file }) => {
    const image = attribute(await parse(file), 'meta[property="og:image"]', 'content') ?? ''
    expect(image.startsWith(SITE)).toBe(true)
    await expect(access(pathOf(`public/${image.slice(SITE.length)}`))).resolves.toBeUndefined()
  })

  it.each(['index.html', 'ko/index.html'])('%s lists both languages', async (file) => {
    const page = await parse(file)
    const alternates = [...page.querySelectorAll('link[rel="alternate"]')].map((link) => [link.getAttribute('hreflang'), link.getAttribute('href')])
    expect(alternates).toEqual([['en', SITE], ['ko', `${SITE}ko/`], ['x-default', SITE]])
  })

  it('lists every page in the sitemap that robots.txt points to', async () => {
    const sitemap = new DOMParser().parseFromString(await read('public/sitemap.xml'), 'application/xml')
    expect([...sitemap.querySelectorAll('loc')].map((loc) => loc.textContent)).toEqual(PAGES.map(({ address }) => address))
    expect(await read('public/robots.txt')).toContain(`Sitemap: ${SITE}sitemap.xml`)
  })
})
