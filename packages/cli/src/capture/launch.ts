import { createRequire } from 'node:module'
import path from 'node:path'
import type { Browser, LaunchOptions } from 'playwright'
import { UsageError } from '../io.js'

export interface BrowserSource {
  searchFrom: string[]
  launchOptions: LaunchOptions | undefined
}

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

function loadChromium(command: string, searchFrom: readonly string[]): typeof import('playwright').chromium {
  for (const directory of searchFrom) {
    const require = createRequire(path.join(directory, 'noop.js'))
    for (const name of PLAYWRIGHT_PACKAGES) {
      let entry: string
      try {
        entry = require.resolve(name)
      } catch {
        continue
      }
      return (require(entry) as typeof import('playwright')).chromium
    }
  }
  throw new UsageError(`featuremap ${command} needs Playwright, which is not installed by default.\nRun: ${INSTALL_HINT}`)
}

export async function launchChromium(command: string, { searchFrom, launchOptions }: BrowserSource): Promise<Browser> {
  const chromium = loadChromium(command, searchFrom)
  try {
    return await chromium.launch(launchOptions)
  } catch (error) {
    if (firstLine(error).includes("Executable doesn't exist")) {
      throw new UsageError(`featuremap ${command}: the browser is not installed.\nRun: npx playwright install chromium`)
    }
    throw new UsageError(`featuremap ${command}: could not start the browser: ${firstLine(error)}`)
  }
}
