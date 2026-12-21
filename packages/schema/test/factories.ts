import { mkdtemp, mkdir, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import type { Card, FeatureMapDocument, Flow } from '../src/index.js'

export function makeCard(overrides: Partial<Card> = {}): Card {
  return { id: 'card-a', title: 'Card A', ...overrides }
}

export function makeFlow(overrides: Partial<Flow> = {}): Flow {
  return {
    id: 'flow-a',
    title: 'Flow A',
    cards: [makeCard(), makeCard({ id: 'card-b', title: 'Card B' })],
    edges: [{ from: 'card-a', to: 'card-b', label: 'Next' }],
    ...overrides,
  }
}

export function makeRawDocument(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schemaVersion: '1.0',
    meta: {
      name: 'Demo',
      frame: 'phone',
      currentVersion: '1.0.0',
      columns: [
        { key: 'web', label: 'Web', kind: 'web' },
        { key: 'app', label: 'App', kind: 'app' },
      ],
      surfaces: ['web', 'app'],
      audiences: { guest: { label: 'Guest' }, admin: { label: 'Admin', tone: 'violet' } },
    },
    flows: [makeFlow()],
    ...overrides,
  }
}

export function makeDocument(overrides: Partial<FeatureMapDocument> = {}): FeatureMapDocument {
  const raw = makeRawDocument()
  return {
    schemaVersion: '1.0',
    meta: {
      ...(raw.meta as FeatureMapDocument['meta']),
      lang: 'en',
      staleAfterDays: 30,
    },
    versions: [],
    flows: [makeFlow()],
    ...overrides,
  }
}

export async function makeTempDir(): Promise<string> {
  return mkdtemp(path.join(os.tmpdir(), 'featuremap-'))
}

export async function writeJson(root: string, relative: string, data: unknown): Promise<void> {
  const file = path.join(root, relative)
  await mkdir(path.dirname(file), { recursive: true })
  await writeFile(file, `${JSON.stringify(data, null, 2)}\n`)
}

export async function writeMultiFileProject(root: string): Promise<void> {
  const { flows, ...config } = makeRawDocument({
    versions: [{ version: '1.0.0', releasedAt: '2026-01-01', snapshot: 'versions/1.0.0.json' }],
  })
  await writeJson(root, 'featuremap.config.json', config)
  const flowList = flows as Flow[]
  await writeJson(root, 'flows/b-second.json', makeFlow({ id: 'flow-b', title: 'Flow B', cards: [makeCard({ id: 'card-c', title: 'Card C' })], edges: [] }))
  await writeJson(root, 'flows/a-first.json', flowList[0])
  await writeJson(root, 'versions/1.0.0.json', { schemaVersion: '1.0', version: '1.0.0', flows: [flowList[0]] })
}
