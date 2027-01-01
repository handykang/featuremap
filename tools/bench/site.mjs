import path from 'node:path'
import { parseArgs } from 'node:util'
import { collectGarbage, footprint, launch, mainThread, openPage } from './browser.mjs'
import { printComparison, summarize } from './stats.mjs'
import { serveFolder } from './static-server.mjs'

const { values } = parseArgs({
  options: {
    repo: { type: 'string', multiple: true, default: [] },
    runs: { type: 'string', default: '5' },
    page: { type: 'string', multiple: true, default: ['', 'demo/?lang=en', 'demo/?dataset=chulgang&lang=ko'] },
  },
})
const FAST_4G = { latency: 40, downloadThroughput: (10 * 1024 * 1024) / 8, uploadThroughput: (5 * 1024 * 1024) / 8 }
const DEVICES = {
  desktop: { network: FAST_4G, locale: 'en-US' },
  phone: { network: FAST_4G, locale: 'en-US', slowdown: 4, viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
}

function watchPage() {
  const marks = (window.__bench = { paint: 0, largest: 0, blocked: 0 })
  new PerformanceObserver((list) => list.getEntries().forEach((entry) => { if (entry.name === 'first-contentful-paint') marks.paint = entry.startTime })).observe({ type: 'paint', buffered: true })
  new PerformanceObserver((list) => list.getEntries().forEach((entry) => { marks.largest = entry.startTime })).observe({ type: 'largest-contentful-paint', buffered: true })
  new PerformanceObserver((list) => list.getEntries().forEach((entry) => { marks.blocked += Math.max(0, entry.duration - 50) })).observe({ type: 'longtask', buffered: true })
}

async function measure(url, device) {
  const browser = await launch()
  const { page, session } = await openPage(browser, device)
  const bytes = { script: 0, all: 0 }
  const kinds = new Map()
  await session.send('Network.enable')
  session.on('Network.responseReceived', ({ requestId, type }) => kinds.set(requestId, type))
  session.on('Network.loadingFinished', ({ requestId, encodedDataLength }) => {
    bytes.all += encodedDataLength / 1024
    if (kinds.get(requestId) === 'Script') bytes.script += encodedDataLength / 1024
  })
  await page.addInitScript(watchPage)
  await page.goto(url, { waitUntil: 'load' })
  await page.waitForTimeout(1500)
  const marks = await page.evaluate(() => window.__bench)
  const { task } = await mainThread(session)
  await collectGarbage(session)
  const { heapMB } = await mainThread(session)
  const { rendererMB } = await footprint(browser)
  await browser.close()
  return {
    'first paint (ms)': marks.paint,
    'largest paint (ms)': marks.largest,
    'blocked time (ms)': marks.blocked,
    'main thread work (ms)': task,
    'script transferred (KB)': bytes.script,
    'all transferred (KB)': bytes.all,
    'JS heap (MB)': heapMB,
    'renderer memory (MB)': rendererMB,
  }
}

const sites = await Promise.all(
  values.repo.map((entry) => entry.split('=')).map(async ([label, folder]) => ({ label, ...(await serveFolder(path.resolve(folder, 'apps/web/dist'))) })),
)
for (const page of values.page) {
  for (const [name, device] of Object.entries(DEVICES)) {
    const found = Object.fromEntries(sites.map(({ label }) => [label, []]))
    for (let run = 0; run < Number(values.runs); run += 1) {
      for (const { label, url } of run % 2 ? [...sites].reverse() : sites) found[label].push(await measure(`${url}${page}`, device))
    }
    printComparison(`/${page}, ${name}`, Object.fromEntries(Object.entries(found).map(([label, list]) => [label, summarize(list)])))
  }
}
for (const site of sites) site.close()
