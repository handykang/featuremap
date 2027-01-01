import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import path from 'node:path'

const { chromium } = createRequire(path.resolve(import.meta.dirname, '../../packages/cli/package.json'))('playwright')
const MEGABYTE = 1024 * 1024
const UNITS = { B: 1 / MEGABYTE, KB: 1 / 1024, MB: 1, GB: 1024 }

export const launch = () => chromium.launch({ channel: 'chromium' })

export async function openPage(browser, { viewport = { width: 1440, height: 900 }, slowdown = 1, network, ...options } = {}) {
  const context = await browser.newContext({ viewport, acceptDownloads: true, ...options })
  const page = await context.newPage()
  const session = await context.newCDPSession(page)
  if (slowdown > 1) await session.send('Emulation.setCPUThrottlingRate', { rate: slowdown })
  if (network) await session.send('Network.emulateNetworkConditions', { offline: false, ...network })
  await session.send('Performance.enable')
  return { page, session, close: () => context.close() }
}

export async function mainThread(session) {
  const { metrics } = await session.send('Performance.getMetrics')
  const read = (name) => metrics.find((metric) => metric.name === name)?.value ?? 0
  return { task: read('TaskDuration') * 1000, script: read('ScriptDuration') * 1000, layout: (read('LayoutDuration') + read('RecalcStyleDuration')) * 1000, heapMB: read('JSHeapUsedSize') / MEGABYTE, nodes: read('Nodes') }
}

function footprintOf(pid) {
  const text = execFileSync('footprint', ['-p', String(pid)], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
  const [, size, unit] = /phys_footprint: ([\d.]+) (\w+)/.exec(text) ?? /Footprint: ([\d.]+) (\w+)/.exec(text) ?? []
  return Number(size) * (UNITS[unit] ?? 1)
}

export async function footprint(browser) {
  const session = await browser.newBrowserCDPSession()
  const { processInfo } = await session.send('SystemInfo.getProcessInfo')
  await session.detach()
  const sumOf = (type) => processInfo.filter((process) => process.type === type).reduce((sum, { id }) => sum + footprintOf(id), 0)
  return { rendererMB: sumOf('renderer'), gpuMB: sumOf('GPU') }
}

export async function collectGarbage(session) {
  await session.send('HeapProfiler.collectGarbage')
  await session.send('HeapProfiler.collectGarbage')
}
