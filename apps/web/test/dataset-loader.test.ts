import { readFile, readdir } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { parseUploadedDataset } from '../src/dataset-loader'

const examplesRoot = fileURLToPath(new URL('../../../examples', import.meta.url))

async function loadDirFiles(dir: string, prefix = ''): Promise<Array<{ name: string; content: string }>> {
  const entries = await readdir(dir, { withFileTypes: true })
  const results: Array<{ name: string; content: string }> = []
  for (const entry of entries) {
    const full = path.join(dir, entry.name)
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name
    if (entry.isDirectory()) {
      results.push(...(await loadDirFiles(full, rel)))
    } else if (entry.name.endsWith('.json')) {
      results.push({ name: rel, content: await readFile(full, 'utf8') })
    }
  }
  return results
}

describe('parseUploadedDataset', () => {
  it('parses a single-file featuremap.json document', async () => {
    const content = await readFile(path.join(examplesRoot, 'single-file/featuremap.json'), 'utf8')

    const result = parseUploadedDataset([{ name: 'featuremap.json', content }])

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.document.meta.name).toBe('Shopfront')
      expect(result.document.flows.length).toBeGreaterThanOrEqual(3)
    }
  })

  it('assembles multi-file config, flows and snapshot files in the browser', async () => {
    const files = await loadDirFiles(path.join(examplesRoot, 'multi-file'))

    const result = parseUploadedDataset(files)

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.document.meta.currentVersion).toBe('1.2.0')
      expect(result.document.flows.map((flow) => flow.id)).toEqual([
        'login',
        'catalog',
        'checkout',
        'admin-orders',
      ])
      expect(typeof result.document.versions[0]?.snapshot).toBe('object')
    }
  })

  it('reports validation errors for invalid JSON and missing config', () => {
    const invalidJson = parseUploadedDataset([{ name: 'broken.json', content: '{not json' }])
    const missingConfig = parseUploadedDataset([
      { name: 'a.json', content: '{}' },
      { name: 'b.json', content: '{}' },
    ])

    expect(invalidJson.ok).toBe(false)
    expect(missingConfig.ok).toBe(false)
    if (!missingConfig.ok) {
      expect(missingConfig.issues[0]?.message).toContain('featuremap.config.json')
    }
  })
})
