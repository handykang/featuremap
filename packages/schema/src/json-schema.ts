import { z } from 'zod'
import {
  FeatureMapConfigSchema,
  FeatureMapDocumentSchema,
  FlowFileSchema,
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
  'v1-snapshot.json': { schema: SnapshotFileSchema, title: 'featuremap versions/*.json (snapshot)' },
} as const

export type JsonSchemaFileName = keyof typeof JSON_SCHEMA_FILES

export function generateJsonSchema(name: JsonSchemaFileName): Record<string, unknown> {
  const { schema, title } = JSON_SCHEMA_FILES[name]
  const generated = z.toJSONSchema(schema, { target: 'draft-7', io: 'input' }) as Record<string, unknown>
  return { ...generated, title }
}
