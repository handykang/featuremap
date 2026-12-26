import { describe, expect, it } from 'vitest'
import { escapeMarkdown, formatMarkdownImage } from '../src/markdown.js'

const withoutBreaks = (text: string) => text.replaceAll('\u200B', '')

describe('escapeMarkdown', () => {
  it('keeps table syntax and tags in text harmless', () => {
    expect(escapeMarkdown('a | b <script>\n*x* `y` [z](w)')).toBe('a \\| b &lt;script&gt; \\*x\\* \\`y\\` \\[z\\](w)')
  })

  it.each([
    ['@someone', /@\w/],
    ['#13', /#\d/],
    ['GH-13', /GH-\d/],
    ['GHSA-cfgh-jmpq-rvwx', /GHSA-c/],
    ['https://github.com/o/r/pull/13', /:\/\/|pull\/\d/],
    ['www.example.com', /www\./],
    ['43a949ebee31da5612c391b2cf8704dbea3c703d', /[0-9a-f]{7}/],
  ])('stops GitHub from linking or notifying for %s without changing how it reads', (text, linked) => {
    const escaped = escapeMarkdown(text)

    expect(escaped).not.toMatch(linked)
    expect(withoutBreaks(escaped).replaceAll('\\', '')).toBe(text)
  })

  it('does not let prices turn into a formula', () => {
    expect(escapeMarkdown('$10 → $20')).toBe('<span>$</span>10 → <span>$</span>20')
  })

  it('leaves ordinary Korean text alone', () => {
    expect(escapeMarkdown('첫 화면 · 정리하기 (데모)')).toBe('첫 화면 · 정리하기 (데모)')
  })
})

describe('formatMarkdownImage', () => {
  it('cannot be broken out of by its address or text', () => {
    const image = formatMarkdownImage({ src: 'https://x/a".png', width: 10, alt: '" onerror="x"> | `' })

    expect(image).toBe('<img src="https://x/a&quot;.png" width="10" alt="&quot; onerror=&quot;x&quot;&gt; &#124; &#96;">')
  })
})
