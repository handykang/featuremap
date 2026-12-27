import { describe, expect, it } from 'vitest'
import { contrast, parseAccent } from '../src/accent.js'

const COLORS = ['#000000', '#ffffff', '#ffe600', '#f5f5f7', '#0b0b0c', '#777777', '#3b82f6', '#0f766e', '#ff0000', '#00ff00', '#0000ff']

describe('parseAccent', () => {
  it.each(COLORS)('keeps text readable on and around %s', (color) => {
    const { light, dark } = parseAccent(color)

    for (const { text, tint, tintText } of [light, dark]) {
      expect(contrast(color, text)).toBeGreaterThanOrEqual(4.5)
      expect(contrast(tint, tintText)).toBeGreaterThanOrEqual(4.5)
    }
  })

  it.each(COLORS)('keeps lines in %s visible on both backgrounds', (color) => {
    const { light, dark } = parseAccent(color)

    expect(contrast(light.line, '#f6f7f9')).toBeGreaterThanOrEqual(3)
    expect(contrast(dark.line, '#12141b')).toBeGreaterThanOrEqual(3)
  })

  it('does not change a color that is already visible', () => {
    expect(parseAccent('#0F766E')).toMatchObject({ color: '#0f766e', light: { line: '#0f766e', text: '#ffffff' } })
  })

  it('reads a short hex color', () => {
    expect(parseAccent('#fa0').color).toBe('#ffaa00')
  })

  it.each(['', 'teal', '0f766e', '#12345', '#0f766e; }'])('rejects %j', (value) => {
    expect(() => parseAccent(value)).toThrow('--accent must be a hex color')
  })
})
