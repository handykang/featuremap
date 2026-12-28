import { createRequire } from 'node:module'

const cliPackage = createRequire(import.meta.url)('../package.json') as { version: string }

export const TOOL_VERSION = cliPackage.version
