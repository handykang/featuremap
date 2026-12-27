import { applyViewerLink, parseViewerLink } from '@featuremap/react'
import { parseFeatureMap } from '@featuremap/schema/browser'

const card = (id: string) => ({ id, title: id, views: { web: { path: '/' } } })
const flow = { id: 'start', title: 'Start', cards: [card('landing'), card('result')], edges: [] }
const document = parseFeatureMap({
  schemaVersion: '1.0',
  meta: { name: 'Sample', frame: 'desktop', currentVersion: '2.0.0', columns: [{ key: 'web', label: 'Web', kind: 'web' }] },
  versions: [
    { version: '1.0.0', title: 'One', snapshot: { flows: [flow] } },
    { version: '2.0.0', title: 'Two' },
  ],
  flows: [flow],
})

const base = parseViewerLink('', document)
const states = [
  { ...base, flowId: 'start' },
  { ...base, cardId: 'landing' },
  { ...base, view: 'list' as const },
  { ...base, version: '1.0.0' },
  { ...base, diffBase: '1.0.0' },
  { ...base, story: ['landing', 'result'], isStoryOpen: true },
  { ...base, replayId: 'walk' },
]

export const sharedLinks = [
  '?dataset=chulgang',
  '?theme=dark',
  '?cmdk=1',
  '?version=1.0.0&base=1.0.0',
  ...states.map((state) => new URL(applyViewerLink('https://example.com/', state, document)).search),
]
