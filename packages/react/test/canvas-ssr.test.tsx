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
