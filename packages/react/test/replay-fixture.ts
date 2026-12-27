import type { FeatureMapDocument, Replay } from '@featuremap/schema/browser'

export const REPLAY: Replay = {
  id: 'checkout',
  title: 'Checkout',
  video: 'replays/checkout.webm',
  size: { width: 1280, height: 800 },
  steps: [
    { card: 'login', title: 'Press login', startsAt: 0, endsAt: 2, action: { type: 'click', at: 1.5, x: 0.2, y: 0.4 } },
    { card: 'login', title: 'Write a name', startsAt: 2.2, endsAt: 5, action: { type: 'type', at: 3, until: 4, x: 0.6, y: 0.8, value: '가나다라' } },
    { card: 'home', title: 'Add photos', startsAt: 9, endsAt: 12, action: { type: 'choose-files', at: 10, x: 0.5, y: 0.5, files: ['a.jpg', 'b.jpg', 'c.jpg'] } },
  ],
}

export function makeReplayDocument(replays: Replay[] = [REPLAY]): FeatureMapDocument {
  return {
    schemaVersion: '1.0',
    meta: {
      name: 'Shop',
      lang: 'en',
      frame: 'desktop',
      currentVersion: '1.0.0',
      columns: [{ key: 'web', label: 'Web', kind: 'web' }],
      audiences: {},
      staleAfterDays: 30,
    },
    versions: [],
    flows: [
      {
        id: 'main',
        title: 'Main',
        cards: [
          { id: 'login', title: 'Login', position: { col: 0, row: 0 } },
          { id: 'home', title: 'Home', position: { col: 1, row: 1 } },
          { id: 'help', title: 'Help', position: { col: 1, row: 0 } },
        ],
        edges: [
          { from: 'login', to: 'home', label: 'Enter' },
          { from: 'login', to: 'help', label: 'Ask' },
        ],
      },
    ],
    replays,
  }
}
