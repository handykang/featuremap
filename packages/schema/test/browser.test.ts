import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import * as browserExports from '@featuremap/schema/browser'

const srcDir = fileURLToPath(new URL('../src', import.meta.url))

describe('@featuremap/schema/browser', () => {
  it('exports pure schema, validation, diff, query and version helpers without loadFeatureMap', () => {
    expect(browserExports.parseFeatureMap).toBeTypeOf('function')
    expect(browserExports.safeParseFeatureMap).toBeTypeOf('function')
    expect(browserExports.diffFeatureMaps).toBeTypeOf('function')
    expect(browserExports.queryFeatureMap).toBeTypeOf('function')
    expect(browserExports.resolveVersionFlows).toBeTypeOf('function')
  })

  it('exposes constants and omits Node file loader', () => {
    expect(browserExports.CURRENT_VERSION_KEYWORD).toBe('current')
    expect(browserExports.CONDITION_FIELDS).toContain('ifBlocked')
    expect(browserExports.AGENT_FIELDS).toContain('routes')
    expect('loadFeatureMap' in browserExports).toBe(false)
    expect('resolveTarget' in browserExports).toBe(false)
  })

  it('re-exports only modules with zero node: imports', async () => {
    const entry = await readFile(path.join(srcDir, 'browser.ts'), 'utf8')
    const modules = [...entry.matchAll(/export \* from '\.\/([^']+)'/g)].map((match) => match[1] as string)
    const files = ['browser.ts', ...modules.map((name) => name.replace(/\.js$/, '.ts'))]

    const contents = await Promise.all(files.map((file) => readFile(path.join(srcDir, file), 'utf8')))
    const offending = files.filter((_, index) => /from ['"]node:/.test(contents[index] ?? ''))

    expect(modules.length).toBeGreaterThan(0)
    expect(offending).toEqual([])
  })
})
