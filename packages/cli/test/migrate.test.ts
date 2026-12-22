import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { loadFeatureMap } from '@featuremap/schema'
import { run } from '../src/cli.js'

const flowDocs = {
  meta: {
    title: 'Legacy',
    frame: 'desktop',
    columns: [{ key: 'web', label: 'Web', kind: 'web' }],
    audiences: { guest: { label: 'Guest' } },
  },
  flows: [
    {
      id: 'a',
      title: 'A',
      cards: [
        { id: 'c1', title: 'C1', access: { who: ['guest'], task: 'browse' }, web: { path: '/' } },
        { id: 'c2', title: 'C2' },
      ],
      edges: [{ from: 'c1', to: 'c2' }],
    },
    { id: 'b', title: 'B', cards: [{ id: 'c3', title: 'C3' }] },
  ],
}

async function cli(...argv: string[]) {
  let stdout = ''
  let stderr = ''
  const code = await run(argv, {
    stdout: (text) => (stdout += text),
    stderr: (text) => (stderr += text),
    now: () => new Date('2026-12-22T00:00:00Z'),
    cwd: process.cwd(),
  })
  return { code, stdout, stderr }
}

let dir: string
let source: string

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'featuremap-migrate-'))
  source = path.join(dir, 'flows.json')
  await writeFile(source, JSON.stringify(flowDocs))
})

describe('featuremap migrate', () => {
  it('writes a single featuremap.json that validates strictly', async () => {
    const out = path.join(dir, 'featuremap.json')

    const result = await cli('migrate', source, '--out', out)
    const doc = await loadFeatureMap(out)

    expect(result.code).toBe(0)
    expect(result.stdout).toContain('2 flows, 3 cards, 1 edges')
    expect(doc.flows[0]?.cards[0]?.conditions).toEqual({ who: ['guest'], what: 'browse' })
  })

  it('writes config, flows and a version snapshot with --split', async () => {
    const out = path.join(dir, 'split')

    const result = await cli('migrate', source, '--out', out, '--split', '--version', '2.0.0')
    const doc = await loadFeatureMap(out)
    const snapshot = JSON.parse(await readFile(path.join(out, 'versions/2.0.0.json'), 'utf8'))

    expect(result.code).toBe(0)
    expect(doc.meta.currentVersion).toBe('2.0.0')
    expect(doc.flows.map((flow) => flow.id)).toEqual(['a', 'b'])
    expect(snapshot.flows).toHaveLength(2)
    expect(typeof doc.versions[0]?.snapshot).toBe('object')
  })

  it('refuses to overwrite existing output without --force', async () => {
    const out = path.join(dir, 'featuremap.json')
    await cli('migrate', source, '--out', out)

    const refused = await cli('migrate', source, '--out', out)
    const forced = await cli('migrate', source, '--out', out, '--force')

    expect(refused.code).toBe(1)
    expect(refused.stderr).toContain('--force')
    expect(forced.code).toBe(0)
  })

  it('requires --out', async () => {
    const result = await cli('migrate', source)

    expect(result.code).toBe(1)
    expect(result.stderr).toContain('--out')
  })

  it('reports invalid input as a validation failure', async () => {
    await writeFile(source, '{"nope":1}')

    const result = await cli('migrate', source, '--out', path.join(dir, 'x.json'))

    expect(result.code).toBe(1)
    expect(result.stderr).toContain('flow-docs')
  })
})
