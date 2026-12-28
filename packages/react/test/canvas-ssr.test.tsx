// @vitest-environment node
import path from 'node:path'
import { loadFeatureMap } from '@featuremap/schema'
import { renderToString } from 'react-dom/server'
import { expect, it } from 'vitest'
import { FeatureMapViewer } from '../src/components/FeatureMapViewer'

it('renders the canvas on the server', async () => {
  const doc = await loadFeatureMap(path.resolve(process.cwd(), 'examples/multi-file'))

  const html = renderToString(<FeatureMapViewer document={doc} defaultView="canvas" />)

  expect(html).toContain('Canvas navigation')
})

it('renders on a server with a shared storyline open', async () => {
  const doc = await loadFeatureMap(path.resolve(process.cwd(), 'examples/multi-file'))

  const html = renderToString(
    <FeatureMapViewer document={doc} defaultStory={['login-form', 'login-error']} defaultStoryOpen />,
  )

  expect(html).toContain('Storyline')
})

it('renders a reader page on a server with a linked replay', async () => {
  const doc = await loadFeatureMap(path.resolve(process.cwd(), 'examples/photosorter'))

  const html = renderToString(<FeatureMapViewer document={doc} isReader defaultReplayId={doc.replays?.[0]?.id} />)

  expect(html).toContain('data-reader')
})

it('renders the chosen column of a shared link on the server', async () => {
  const doc = await loadFeatureMap(path.resolve(process.cwd(), 'tools/viewer-map/sample/featuremap.json'))
  const column = doc.meta.columns.find(({ frame }) => frame === 'phone')!

  const html = renderToString(<FeatureMapViewer document={doc} defaultColumnKey={column.key} resolveImageUrl={(image) => image} />)

  expect(html).toContain('cart-phone.svg')
  expect(html).not.toContain('pay-web.svg')
})
