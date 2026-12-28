import { access, cp, mkdir, mkdtemp, readFile, rename, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { run } from '../src/cli.js'
import { startDevServer, type DevServer } from '../src/dev-server.js'

const examplesDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../examples')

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

async function tmp(): Promise<string> {
  return mkdtemp(path.join(os.tmpdir(), 'featuremap-build-'))
}

async function replaceFile(file: string, content: string): Promise<void> {
  await writeFile(`${file}.next`, content)
  await rename(`${file}.next`, file)
}

async function exists(file: string): Promise<boolean> {
  return access(file).then(() => true, () => false)
}

describe('build', () => {
  it.each(['single-file/featuremap.json', 'multi-file', 'photosorter'])('builds a static bundle for %s', async (example) => {
    const out = await tmp()
    const result = await cli('build', path.join(examplesDir, example), '-o', out)
    expect(result.code).toBe(0)

    const html = await readFile(path.join(out, 'index.html'), 'utf8')
    expect(html).toContain('<div id="root"></div>')
    expect(html).toMatch(/<script type="module"[^>]+src="\.\/assets\/index-[^"]+\.js"/)
    expect(html).not.toContain('<base ')

    const bundle = JSON.parse(await readFile(path.join(out, 'featuremap-bundle.json'), 'utf8'))
    expect(bundle.ok).toBe(true)
    expect(bundle.assetBase).toBe('featuremap-assets/')
    expect(bundle.document.flows.length).toBeGreaterThan(0)
  })

  it('copies local images referenced by cards and version snapshots', async () => {
    const out = await tmp()
    const result = await cli('build', path.join(examplesDir, 'photosorter'), '-o', out, '--json')
    const summary = JSON.parse(result.stdout)
    expect(summary).toMatchObject({ built: true, missingAssets: [] })
    expect(summary.assets).toBeGreaterThanOrEqual(6)
    expect(await exists(path.join(out, 'featuremap-assets/shots/landing-v1.1.webp'))).toBe(true)
    expect(await exists(path.join(out, 'featuremap-assets/shots/landing-v1.0.webp'))).toBe(true)
  })

  it('supports sub-path deployment with --base and --title', async () => {
    const out = await tmp()
    const result = await cli('build', path.join(examplesDir, 'photosorter'), '-o', out, '--base', 'docs/featuremap', '--title', 'A <b> & C')
    expect(result.code).toBe(0)
    const html = await readFile(path.join(out, 'index.html'), 'utf8')
    expect(html).toContain('<base href="/docs/featuremap/" />')
    expect(html).toContain('<title>A &lt;b&gt; &amp; C</title>')
  })

  it('exits 1 with the validation issues when the input is invalid', async () => {
    const source = await tmp()
    await cp(path.join(examplesDir, 'single-file'), source, { recursive: true })
    await writeFile(path.join(source, 'featuremap.json'), '{ not json')
    const out = path.join(await tmp(), 'dist')
    const result = await cli('build', path.join(source, 'featuremap.json'), '-o', out)
    expect(result.code).toBe(1)
    expect(result.stderr).toContain('invalid JSON')
    expect(await exists(out)).toBe(false)
  })

  it('refuses to overwrite an unrelated non-empty directory', async () => {
    const out = await tmp()
    await writeFile(path.join(out, 'keep.txt'), 'x')
    const result = await cli('build', path.join(examplesDir, 'multi-file'), '-o', out)
    expect(result.code).toBe(1)
    expect(await exists(path.join(out, 'keep.txt'))).toBe(true)
  })
})

describe('dev', () => {
  let server: DevServer | undefined
  afterEach(async () => {
    await server?.close()
    server = undefined
  })

  async function start(target: string) {
    const reloads: boolean[] = []
    server = await startDevServer({
      target,
      port: 0,
      portExplicit: true,
      host: '127.0.0.1',
      pollIntervalMs: 30,
      onReload: (payload) => reloads.push(payload.ok),
    })
    return { url: server.url, reloads }
  }

  async function waitFor(check: () => boolean | Promise<boolean>): Promise<void> {
    for (let i = 0; i < 100; i++) {
      if (await check()) return
      await new Promise((resolve) => setTimeout(resolve, 30))
    }
    throw new Error('timed out waiting for condition')
  }

  it('serves the viewer, data and image assets', async () => {
    const { url } = await start(path.join(examplesDir, 'photosorter'))
    const index = await fetch(`${url}/`)
    expect(index.status).toBe(200)
    expect(await index.text()).toContain('window.__FEATUREMAP_DEV__ = true')

    const data = await fetch(`${url}/__featuremap/data.json`)
    expect(data.status).toBe(200)
    expect(((await data.json()) as { ok: boolean }).ok).toBe(true)

    const image = await fetch(`${url}/__featuremap/assets/shots/landing-v1.1.webp`)
    expect(image.status).toBe(200)
    expect(image.headers.get('content-type')).toBe('image/webp')

    expect((await fetch(`${url}/__featuremap/assets/..%2F..%2Fpackage.json`)).status).toBe(403)
    expect((await fetch(`${url}/__featuremap/assets/nope.png`)).status).toBe(404)
  })

  it('reloads on edit, keeps serving on errors and recovers on fix', async () => {
    const source = await tmp()
    await cp(path.join(examplesDir, 'single-file'), source, { recursive: true })
    const file = path.join(source, 'featuremap.json')
    const original = await readFile(file, 'utf8')
    const { url, reloads } = await start(source + '/featuremap.json')
    const events = await fetch(`${url}/__featuremap/events`)
    const reader = events.body!.getReader()
    const decoder = new TextDecoder()
    let received = ''
    const pump = (async () => {
      for (;;) {
        const { value, done } = await reader.read()
        if (done) return
        received += decoder.decode(value)
      }
    })()

    const read = async () => (await (await fetch(`${url}/__featuremap/data.json`)).json()) as { ok: boolean; document?: { meta: { name: string } } }

    await replaceFile(file, JSON.stringify({ ...JSON.parse(original), meta: { ...JSON.parse(original).meta, name: 'Renamed' } }))
    await waitFor(async () => (await read()).document?.meta.name === 'Renamed')
    await waitFor(() => received.includes('event: update'))

    await replaceFile(file, '{ broken')
    await waitFor(async () => !(await read()).ok)
    expect((await fetch(`${url}/`)).status).toBe(200)

    await replaceFile(file, original)
    await waitFor(async () => (await read()).ok)
    expect(reloads).toEqual([true, false, true])

    await server!.close()
    server = undefined
    await pump
  })

  it('reloads when a story file is added', async () => {
    const source = await tmp()
    await cp(path.join(examplesDir, 'multi-file'), source, { recursive: true })
    await mkdir(path.join(source, 'stories'))
    const { url } = await start(source)
    await replaceFile(path.join(source, 'stories/order.json'), JSON.stringify({ id: 'order', title: 'Order', steps: [{ card: 'cart' }] }))

    const hasStory = async () => {
      const { document } = (await (await fetch(`${url}/__featuremap/data.json`)).json()) as { document: { stories?: unknown[] } }
      return document.stories?.length === 1
    }
    await expect(waitFor(hasStory)).resolves.toBeUndefined()
  })

  it('moves to the next port when the default is taken, and fails on an explicit port', async () => {
    const first = await start(path.join(examplesDir, 'multi-file'))
    const port = server!.port
    const second = await startDevServer({ target: path.join(examplesDir, 'multi-file'), port, portExplicit: false, host: '127.0.0.1' })
    expect(second.port).toBeGreaterThan(port)
    await second.close()
    await expect(
      startDevServer({ target: path.join(examplesDir, 'multi-file'), port, portExplicit: true, host: '127.0.0.1' }),
    ).rejects.toThrow(/already in use/)
    expect(first.url).toContain(String(port))
  })

  it('fails the command for a missing path', async () => {
    const result = await cli('dev', '/nonexistent/featuremap')
    expect(result.code).toBe(1)
    expect(result.stderr).toContain('does not exist')
  })
})
