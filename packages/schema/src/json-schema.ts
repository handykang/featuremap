import { z } from 'zod'
import { ChecksFileSchema } from './checks-schema.js'
import {
  FeatureMapConfigSchema,
  FeatureMapDocumentSchema,
  FlowFileSchema,
  LocaleFileSchema,
  ReplayFileSchema,
  SnapshotFileSchema,
  StoryFileSchema,
} from './schema.js'

export const JSON_SCHEMA_FILES = {
  'v1.json': { schema: FeatureMapDocumentSchema, title: 'featuremap document (single file)' },
  'v1-config.json': { schema: FeatureMapConfigSchema, title: 'featuremap.config.json (multi file)' },
  'v1-flow.json': { schema: FlowFileSchema, title: 'featuremap flows/*.json (one flow)' },
  'v1-replay.json': { schema: ReplayFileSchema, title: 'featuremap replays/*.json (one recorded flow)' },
  'v1-story.json': { schema: StoryFileSchema, title: 'featuremap stories/*.json (one story)' },
  'v1-locale.json': { schema: LocaleFileSchema, title: 'featuremap locales/<language>/*.json (translations)' },
  'v1-snapshot.json': { schema: SnapshotFileSchema, title: 'featuremap versions/*.json (snapshot)' },
  'v1-checks.json': { schema: ChecksFileSchema, title: 'featuremap checks file (scenarios and their runs)' },
} as const

export type JsonSchemaFileName = keyof typeof JSON_SCHEMA_FILES

export function generateJsonSchema(name: JsonSchemaFileName): Record<string, unknown> {
  const { schema, title } = JSON_SCHEMA_FILES[name]
  const generated = z.toJSONSchema(schema, { target: 'draft-7', io: 'input' }) as Record<string, unknown>
  return { ...generated, title }
}
