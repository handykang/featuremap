import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Ajv } from 'ajv'
import { describe, expect, it } from 'vitest'
import { ChecksFileSchema, generateJsonSchema, JSON_SCHEMA_FILES, type JsonSchemaFileName } from '../src/index.js'
import { makeRawDocument } from './factories.js'

const schemaDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../schema')
const repoRoot = path.resolve(schemaDir, '../../..')
const names = Object.keys(JSON_SCHEMA_FILES) as JsonSchemaFileName[]

describe('generated JSON Schema', () => {
  it.each(names)('schema/%s is in sync with the Zod schema (run pnpm schema:generate)', async (name) => {
    const onDisk = JSON.parse(await readFile(path.join(schemaDir, name), 'utf8'))
    expect(onDisk).toEqual(generateJsonSchema(name))
  })

  it('is a draft-07 object schema that forbids additional properties', () => {
    const schema = generateJsonSchema('v1.json') as Record<string, unknown>
    expect(schema.$schema).toBe('http://json-schema.org/draft-07/schema#')
    expect(schema.type).toBe('object')
    expect(schema.additionalProperties).toBe(false)
    expect(Object.keys(schema.properties as object)).toEqual(['$schema', 'schemaVersion', 'meta', 'versions', 'flows', 'replays', 'stories', 'locales'])
  })

  it('describes the 5W1H conditions block', () => {
    const text = JSON.stringify(generateJsonSchema('v1.json'))
    for (const field of ['who', 'when', 'where', 'what', 'why', 'how', 'ifBlocked']) {
      expect(text).toContain(`"${field}":`)
    }
  })

  it('requires only the fields that have no default', () => {
    const schema = generateJsonSchema('v1.json') as { required: string[] }
    expect(schema.required).toEqual(['schemaVersion', 'meta', 'flows'])
  })

  it('is a valid JSON Schema that accepts a valid document and rejects typos and bad references', () => {
    const ajv = new Ajv({ strict: false })
    const validate = ajv.compile(generateJsonSchema('v1.json'))
    expect(validate(makeRawDocument())).toBe(true)
    expect(validate({ ...makeRawDocument(), extra: true })).toBe(false)
    expect(validate(makeRawDocument({ schemaVersion: '2.0' }))).toBe(false)
    const typo = makeRawDocument({ flows: [{ id: 'f', title: 'F', cards: [{ id: 'c', titel: 'x' }] }] })
    expect(validate(typo)).toBe(false)
  })

  it('rejects a server address as the environment, like the loader does', () => {
    const validate = new Ajv({ strict: false }).compile(generateJsonSchema('v1.json'))
    const withEnvironment = (environment: string) =>
      makeRawDocument({ flows: [{ id: 'f', title: 'F', cards: [{ id: 'c', title: 'C', views: { web: { shot: { environment } } } }] }] })
    expect(validate(withEnvironment('staging'))).toBe(true)
    expect(validate(withEnvironment('http://localhost'))).toBe(false)
  })

  it.each<[string, object, boolean]>([
    ['a blocked run with a reason', { result: 'blocked', reason: 'No account' }, true],
    ['a blocked run without a reason', { result: 'blocked' }, false],
    ['a server address as the environment', { result: 'passed', environment: 'http://localhost' }, false],
    ['a time without a time zone', { result: 'passed', ranAt: '2026-01-02T09:00:00' }, false],
  ])('judges %s in a checks file like the loader does', (_name, overrides, isValid) => {
    const validate = new Ajv({ strict: false, validateFormats: false }).compile(generateJsonSchema('v1-checks.json'))
    const run = { id: 'r', scenarioId: 's', scenarioVersion: 1, ranAt: '2026-01-02T09:00:00Z', actual: 'Opened', ...overrides }
    const file = { schemaVersion: 1, scenarios: [], runs: [run] }

    expect(validate(file)).toBe(isValid)
    expect(ChecksFileSchema.safeParse(file).success).toBe(isValid)
  })

  it.each([
    ['examples/single-file/featuremap.json', 'v1.json'],
    ['examples/multi-file/featuremap.config.json', 'v1-config.json'],
    ['examples/multi-file/flows/03-checkout.json', 'v1-flow.json'],
    ['examples/multi-file/locales/ko/01-login.json', 'v1-locale.json'],
    ['examples/multi-file/versions/1.1.0.json', 'v1-snapshot.json'],
  ] as const)('%s validates against schema/%s', async (file, name) => {
    const ajv = new Ajv({ strict: false })
    const validate = ajv.compile(generateJsonSchema(name))
    const data = JSON.parse(await readFile(path.join(repoRoot, file), 'utf8'))
    expect(validate(data), JSON.stringify(validate.errors)).toBe(true)
  })
})
