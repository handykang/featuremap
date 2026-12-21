import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { FeatureMapValidationError, loadFeatureMap } from '../src/index.js'
import { makeRawDocument, makeTempDir, writeJson, writeMultiFileProject } from './factories.js'

const examplesDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../examples')

async function loadIssues(target: string): Promise<string[]> {
  try {
    await loadFeatureMap(target)
    return []
  } catch (error) {
    if (error instanceof FeatureMapValidationError) {
      return error.issues.map((issue) => [issue.file, issue.path, issue.message].filter(Boolean).join(' | '))
    }
    throw error
  }
}

describe('loadFeatureMap: single file', () => {
  it('loads a single JSON file', async () => {
    const root = await makeTempDir()
    await writeJson(root, 'featuremap.json', makeRawDocument())
    const doc = await loadFeatureMap(path.join(root, 'featuremap.json'))
    expect(doc.meta.name).toBe('Demo')
    expect(doc.flows.map((flow) => flow.id)).toEqual(['flow-a'])
  })

  it('reports invalid JSON with the file name', async () => {
    const root = await makeTempDir()
    const { writeFile } = await import('node:fs/promises')
    await writeFile(path.join(root, 'featuremap.json'), '{ nope')
    const issues = await loadIssues(path.join(root, 'featuremap.json'))
    expect(issues[0]).toMatch(/^featuremap\.json \| invalid JSON/)
  })

  it('reports a missing path', async () => {
    expect(await loadIssues('/definitely/not/here.json')).toEqual(['/definitely/not/here.json | path does not exist'])
  })

  it('fails on unknown fields', async () => {
    const root = await makeTempDir()
    await writeJson(root, 'featuremap.json', makeRawDocument({ flowz: [] }))
    expect((await loadIssues(path.join(root, 'featuremap.json'))).join('\n')).toContain('flowz')
  })

  it('resolves a snapshot path reference into an inline snapshot', async () => {
    const root = await makeTempDir()
    await writeJson(root, 'featuremap.json', makeRawDocument({ versions: [{ version: '0.1.0', snapshot: 'versions/0.1.0.json' }] }))
    await writeJson(root, 'versions/0.1.0.json', { schemaVersion: '1.0', version: '0.1.0', flows: [] })
    const doc = await loadFeatureMap(path.join(root, 'featuremap.json'))
    expect(doc.versions[0]?.snapshot).toEqual({ flows: [] })
  })
})

describe('loadFeatureMap: multi file', () => {
  it('merges config, flows in filename order and version snapshots', async () => {
    const root = await makeTempDir()
    await writeMultiFileProject(root)
    const doc = await loadFeatureMap(root)
    expect(doc.flows.map((flow) => flow.id)).toEqual(['flow-a', 'flow-b'])
    expect(doc.versions[0]?.snapshot).toMatchObject({ flows: [{ id: 'flow-a' }] })
  })

  it('returns the same normalized document as the equivalent single file', async () => {
    const multi = await makeTempDir()
    await writeMultiFileProject(multi)
    const fromDirectory = await loadFeatureMap(multi)

    const single = await makeTempDir()
    await writeJson(single, 'featuremap.json', {
      ...makeRawDocument({ versions: [{ version: '1.0.0', releasedAt: '2026-01-01', snapshot: 'versions/1.0.0.json' }] }),
      flows: fromDirectory.flows,
    })
    await writeJson(single, 'versions/1.0.0.json', { schemaVersion: '1.0', version: '1.0.0', flows: [fromDirectory.flows[0]] })
    expect(await loadFeatureMap(path.join(single, 'featuremap.json'))).toEqual(fromDirectory)
  })

  it('is deterministic across repeated loads', async () => {
    const root = await makeTempDir()
    await writeMultiFileProject(root)
    expect(await loadFeatureMap(root)).toEqual(await loadFeatureMap(root))
  })

  it('fails when featuremap.config.json is missing', async () => {
    const root = await makeTempDir()
    expect((await loadIssues(root))[0]).toMatch(/^featuremap\.config\.json \| file not found/)
  })

  it('reports duplicate flow ids across files', async () => {
    const root = await makeTempDir()
    await writeMultiFileProject(root)
    await writeJson(root, 'flows/c-dup.json', { id: 'flow-a', title: 'Again', cards: [{ id: 'unique', title: 'U' }] })
    expect(await loadIssues(root)).toContain('flows | duplicate flow id "flow-a"')
  })

  it('reports duplicate card ids across files', async () => {
    const root = await makeTempDir()
    await writeMultiFileProject(root)
    await writeJson(root, 'flows/c-dup.json', { id: 'flow-c', title: 'C', cards: [{ id: 'card-a', title: 'Dup' }] })
    expect(await loadIssues(root)).toContain('flows | duplicate card id "card-a"')
  })

  it('names the flow file that has an unknown field', async () => {
    const root = await makeTempDir()
    await writeMultiFileProject(root)
    await writeJson(root, 'flows/c-typo.json', { id: 'flow-c', title: 'C', cards: [], colour: 'red' })
    const issues = await loadIssues(root)
    expect(issues.some((issue) => issue.startsWith('flows/c-typo.json'))).toBe(true)
  })

  it('rejects a snapshot whose version differs from its entry', async () => {
    const root = await makeTempDir()
    await writeMultiFileProject(root)
    await writeJson(root, 'versions/1.0.0.json', { schemaVersion: '1.0', version: '9.9.9', flows: [] })
    expect((await loadIssues(root)).join('\n')).toContain('declares version "9.9.9"')
  })

  it('rejects snapshot files that no entry references and paths that escape the directory', async () => {
    const root = await makeTempDir()
    await writeMultiFileProject(root)
    await writeJson(root, 'versions/2.0.0.json', { schemaVersion: '1.0', version: '2.0.0', flows: [] })
    expect((await loadIssues(root)).join('\n')).toContain('versions/2.0.0.json | snapshot file does not belong')

    const { flows: _flows, ...config } = makeRawDocument({ versions: [{ version: '1.0.0', snapshot: '../outside.json' }] })
    await writeJson(root, 'featuremap.config.json', config)
    expect((await loadIssues(root)).join('\n')).toContain('must stay inside')
  })

  it('discovers versions/<version>.json when the entry has no snapshot field', async () => {
    const root = await makeTempDir()
    await writeMultiFileProject(root)
    const { flows: _flows, ...config } = makeRawDocument({ versions: [{ version: '1.0.0' }] })
    await writeJson(root, 'featuremap.config.json', config)
    const doc = await loadFeatureMap(root)
    expect(doc.versions[0]?.snapshot).toMatchObject({ flows: [{ id: 'flow-a' }] })
  })
})

describe('bundled examples', () => {
  it('loads examples/single-file', async () => {
    const doc = await loadFeatureMap(path.join(examplesDir, 'single-file/featuremap.json'))
    expect(doc.flows.length).toBeGreaterThan(0)
  })

  it('loads examples/multi-file with two snapshot versions', async () => {
    const doc = await loadFeatureMap(path.join(examplesDir, 'multi-file'))
    expect(doc.versions.filter((entry) => typeof entry.snapshot === 'object').map((entry) => entry.version)).toEqual(['1.0.0', '1.1.0'])
  })

  it('single-file and multi-file examples describe the same current flows', async () => {
    const single = await loadFeatureMap(path.join(examplesDir, 'single-file/featuremap.json'))
    const multi = await loadFeatureMap(path.join(examplesDir, 'multi-file'))
    expect(multi.flows).toEqual(single.flows)
  })
})
