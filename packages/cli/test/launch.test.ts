import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { explainMissingPlaywright, explainScreencastFailure, installCommand, launchChromium } from '../src/capture/launch.js'

let root: string

beforeEach(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), 'featuremap-launch-'))
})

async function installFakePlaywright(launchError: string): Promise<void> {
  const folder = path.join(root, 'node_modules/playwright')
  await mkdir(folder, { recursive: true })
  await writeFile(path.join(folder, 'package.json'), JSON.stringify({ name: 'playwright', version: '1.70.2', main: 'index.js' }))
  await writeFile(
    path.join(folder, 'index.js'),
    `exports.chromium = { launch: async () => { throw new Error(${JSON.stringify(launchError)}) } }`,
  )
}

const launch = () => launchChromium('capture', { searchFrom: [root], launchOptions: undefined })

describe('launchChromium', () => {
  it('names the version it found when the browser is missing', async () => {
    await installFakePlaywright("browserType.launch: Executable doesn't exist at /cache/chrome")

    await expect(launch()).rejects.toThrow('Run: npx playwright@1.70.2 install chromium')
  })

  it('offers a way out when the chosen browser channel is missing', async () => {
    await installFakePlaywright("browserType.launch: Chromium distribution 'chrome' is not found at /opt/google/chrome")

    await expect(launch()).rejects.toThrow(/'chrome' is not found at \/opt\/google\/chrome\nInstall Chrome, or remove launchOptions\.channel/)
  })

  it('passes on any other reason', async () => {
    await installFakePlaywright('browserType.launch: Target closed')

    await expect(launch()).rejects.toThrow('could not start the browser: browserType.launch: Target closed')
  })
})

describe('explainMissingPlaywright', () => {
  it('names each project folder once, and not the folder of the CLI itself', () => {
    const cliCommands = path.resolve(import.meta.dirname, '../src/commands')

    expect(explainMissingPlaywright('capture', ['/map', '/shop', '/map', cliCommands]).message).toContain(
      '\nRun in /map or /shop: npm i -D playwright && npx playwright install chromium',
    )
  })

  it.each([
    ['record', 'needs Playwright 1.64 or newer, which'],
    ['capture', 'needs Playwright, which'],
  ])('tells %s which version it needs', (command, message) => {
    expect(explainMissingPlaywright(command, ['/map']).message).toContain(message)
  })
})

it.each([
  ['playwright', 'npx playwright@1.70.2 install chromium'],
  ['@playwright/test', 'npx playwright@1.70.2 install chromium'],
  ['playwright-core', 'npx playwright-core@1.70.2 install chromium'],
])('installs a browser for %s with a command that exists', (name, command) => {
  expect(installCommand({ name, version: '1.70.2' }, 'chromium')).toBe(command)
})

describe('explainScreencastFailure', () => {
  it('names the version it found when only a system browser is there', async () => {
    await installFakePlaywright('')
    const missing = new Error("screencast.start: Executable doesn't exist at /cache/ffmpeg-1013/ffmpeg-linux")

    expect(String(explainScreencastFailure(missing, [root]))).toMatch(/npx playwright@1\.70\.2 install ffmpeg/)
  })

  it('passes on any other reason', () => {
    const other = new Error('Target closed')

    expect(explainScreencastFailure(other, [root])).toBe(other)
  })
})
