import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const APP_ENTRIES = ['apps/web', 'apps/viewer']
const SOURCE_ROOTS = ['packages/react/src', 'apps/web/src', 'apps/viewer/src']
const FULL_HEIGHT_IGNORING_ADDRESS_BAR = /\b(?:min-|max-)?h-(?:screen|lvh)\b|\b100l?vh\b/

const PHONE_WITH_ADDRESS_BAR = { vh: 844, lvh: 844, svh: 788, dvh: 788 } as const

const read = (file: string) => readFileSync(path.resolve(file), 'utf8')

function shellHeightOn(viewport: Record<string, number>): number {
  const shell = /@utility fm-app-shell \{([^}]*)\}/.exec(read('packages/react/src/styles.css'))?.[1] ?? ''
  const heights = [...shell.matchAll(/(?:^|\s)height:\s*([\d.]+)([a-z]+);/g)]
  const [, amount = NaN, unit = ''] = heights.at(-1) ?? []
  return (Number(amount) / 100) * (viewport[unit] ?? NaN)
}

function sourceFiles(root: string): string[] {
  return readdirSync(path.resolve(root), { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.(tsx?|css)$/.test(file))
    .map((file) => path.join(root, file))
}

describe('app shell on a phone', () => {
  it('ends where the address bar leaves off, not below the screen', () => {
    expect(shellHeightOn(PHONE_WITH_ADDRESS_BAR)).toBe(PHONE_WITH_ADDRESS_BAR.dvh)
  })

  it.each(APP_ENTRIES)('%s uses the shell and reports the safe area', (app) => {
    expect(read(`${app}/src/App.tsx`)).toContain('className="fm-app-shell"')
    expect(read(`${app}/index.html`)).toContain('viewport-fit=cover')
  })

  it('has no other full-height rule that ignores the address bar', () => {
    const offenders = SOURCE_ROOTS.flatMap(sourceFiles).filter((file) => {
      const withoutFallback = read(file).replace('  height: 100vh;\n  height: 100dvh;', '')
      return FULL_HEIGHT_IGNORING_ADDRESS_BAR.test(withoutFallback)
    })

    expect(offenders).toEqual([])
  })
})
