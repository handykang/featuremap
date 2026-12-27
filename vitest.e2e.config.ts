import { mergeConfig } from 'vitest/config'
import base from './vitest.config'

const config = mergeConfig(base, {})
config.test = { ...config.test, include: ['packages/*/e2e/**/*.e2e.ts'], testTimeout: 60_000, hookTimeout: 60_000, maxConcurrency: 3 }

export default config
