import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { generateJsonSchema, JSON_SCHEMA_FILES, type JsonSchemaFileName } from '../json-schema.js'

const outputDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../schema')

await mkdir(outputDir, { recursive: true })
for (const name of Object.keys(JSON_SCHEMA_FILES) as JsonSchemaFileName[]) {
  await writeFile(path.join(outputDir, name), `${JSON.stringify(generateJsonSchema(name), null, 2)}\n`)
}
