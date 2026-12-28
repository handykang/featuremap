import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Browser, BrowserType, LaunchOptions } from 'playwright'
import { UsageError } from '../io.js'

export interface BrowserSource {
  searchFrom: string[]
  launchOptions: LaunchOptions | undefined
}

interface Playwright {
  name: string
  version: string
  chromium: BrowserType
}

const cliFolder = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const PLAYWRIGHT_PACKAGES = ['playwright', '@playwright/test', 'playwright-core']
const INSTALL_HINT = 'npm i -D playwright && npx playwright install chromium'
const ANSI_CODES = /\u001b\[[0-9;]*m/g

export function messageLines(error: unknown): string[] {
  const message = error instanceof Error ? error.message : String(error)
  return message.replace(ANSI_CODES, '').split('\n').map((line) => line.trim())
}

export function firstLine(error: unknown): string {
  return messageLines(error)[0]!
}

function findPlaywright(searchFrom: readonly string[]): Playwright | null {
  for (const directory of searchFrom) {
    const require = createRequire(path.join(directory, 'noop.js'))
    for (const name of PLAYWRIGHT_PACKAGES) {
      let entry: string
      try {
        entry = require.resolve(name)
      } catch {
        continue
      }
      const { version } = require(`${name}/package.json`) as { version: string }
      return { name, version, chromium: (require(entry) as typeof import('playwright')).chromium }
    }
  }
  return null
}

export function installCommand({ name, version }: Pick<Playwright, 'name' | 'version'>, what: 'chromium' | 'ffmpeg'): string {
  return `npx ${name === 'playwright-core' ? name : 'playwright'}@${version} install ${what}`
}

export function explainMissingPlaywright(command: string, searchFrom: readonly string[]): UsageError {
  const projectFolders = [...new Set(searchFrom)].filter((directory) => directory !== cliFolder && !directory.startsWith(cliFolder + path.sep))
  const needed = command === 'record' ? 'Playwright 1.64 or newer' : 'Playwright'
  return new UsageError(
    `featuremap ${command} needs ${needed}, which is not installed by default.\nRun in ${projectFolders.join(' or ')}: ${INSTALL_HINT}`,
  )
}

function requirePlaywright(command: string, searchFrom: readonly string[]): Playwright {
  const playwright = findPlaywright(searchFrom)
  if (!playwright) throw explainMissingPlaywright(command, searchFrom)
  return playwright
}

export function explainScreencastFailure(error: unknown, searchFrom: readonly string[]): unknown {
  if (!firstLine(error).includes("Executable doesn't exist")) return error
  const install = installCommand(requirePlaywright('record', searchFrom), 'ffmpeg')
  return new UsageError(`featuremap record: Playwright's own video writer is not installed.\nRun: ${install}`)
}

export async function launchChromium(command: string, { searchFrom, launchOptions }: BrowserSource): Promise<Browser> {
  const playwright = requirePlaywright(command, searchFrom)
  try {
    return await playwright.chromium.launch(launchOptions)
  } catch (error) {
    const reason = firstLine(error)
    if (reason.includes("Executable doesn't exist")) {
      throw new UsageError(`featuremap ${command}: the browser is not installed.\nRun: ${installCommand(playwright, 'chromium')}`)
    }
    const missingChannel = /distribution '([^']+)' is not found/.exec(reason)?.[1]
    const wayOut = missingChannel
      ? `\nInstall ${missingChannel === 'chrome' ? 'Chrome' : missingChannel}, or remove launchOptions.channel from the capture config`
      : ''
    throw new UsageError(`featuremap ${command}: could not start the browser: ${reason}${wayOut}`)
  }
}
