// @vitest-environment jsdom
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { HOME_CONTENT, INSTALL_COMMANDS } from '../src/home/content'
import { HomePage } from '../src/home/HomePage'

const readme = (name: string) => readFile(path.resolve(import.meta.dirname, '../../..', name), 'utf8')
const parse = (language: 'en' | 'ko') => new DOMParser().parseFromString(renderToString(<HomePage language={language} />), 'text/html')

describe.each(['en', 'ko'] as const)('home page in %s', (language) => {
  it('has one main heading and describes every picture', () => {
    const page = parse(language)

    expect(page.querySelectorAll('h1')).toHaveLength(1)
    expect([...page.images].filter((image) => !image.alt)).toEqual([])
  })

  it('points every link inside the page at something that exists', () => {
    const page = parse(language)
    const anchors = [...page.querySelectorAll('a[href^="#"]')].map((link) => link.getAttribute('href')!.slice(1))

    expect(anchors.filter((id) => !page.getElementById(id))).toEqual([])
  })

  it('tells the demo which language to come back to', () => {
    const demos = [...parse(language).querySelectorAll('a[href*="demo/"]')].map((link) => link.getAttribute('href')!)

    expect(demos.filter((href) => new URL(href, 'https://example.com/').searchParams.get('lang') !== language)).toEqual([])
  })

  it('opens the demo from its own folder', () => {
    const page = parse(language)
    const root = language === 'ko' ? '../demo/' : './demo/'

    expect(page.querySelectorAll(`a[href^="${root}"]`).length).toBeGreaterThan(4)
  })

  it('shows the real use between the features and the start guide', () => {
    const sections = [...parse(language).querySelectorAll('main > section')].map((section) => section.getAttribute('aria-labelledby'))

    expect(sections.slice(-3)).toEqual(['more-title', 'use-case-title', 'start-title'])
  })

  it('keeps the real use pictures out of the first load and reserves their space', () => {
    const pictures = [...parse(language).querySelectorAll('#use-case img')]

    expect(pictures).toHaveLength(4)
    expect(pictures.map((picture) => picture.getAttribute('src'))).toEqual(
      expect.arrayContaining([expect.stringContaining('usecase-map-light'), expect.stringContaining('usecase-map-dark')]),
    )
    for (const picture of pictures) {
      expect(picture.getAttribute('loading')).toBe('lazy')
      expect(Number(picture.getAttribute('width'))).toBeGreaterThan(0)
      expect(Number(picture.getAttribute('height'))).toBeGreaterThan(0)
    }
  })

  it('links the real use to the public Chulgang sample', () => {
    const link = parse(language).querySelector('#use-case a[href*="demo/"]')!

    expect(new URL(link.getAttribute('href')!, 'https://example.com/').searchParams.get('dataset')).toBe('chulgang')
  })
})

describe('home page text', () => {
  it('never tells people to install from npm while it is unpublished', () => {
    expect(INSTALL_COMMANDS.join('\n')).not.toMatch(/\bnpm (i|install)\b|\bnpx /)
  })

  it.each(['README.md', 'README.ko.md'])('clones and builds the same way as %s', async (name) => {
    const text = await readme(name)

    for (const command of INSTALL_COMMANDS.slice(0, 3)) expect(text).toContain(command)
  })

  it('keeps Korean out of the English page, apart from the language switch', () => {
    const { otherLanguage: _switch, ...english } = HOME_CONTENT.en

    expect(JSON.stringify(english)).not.toMatch(/[가-힣]/)
  })
})
