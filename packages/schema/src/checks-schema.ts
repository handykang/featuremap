import { z } from 'zod'
import { ShotSchema } from './schema.js'

export const CHECKS_SCHEMA_VERSION = 1

const RequiredTextSchema = z.string().min(1)
const ScenarioVersionSchema = z.number().int().positive()

export const ScenarioSchema = z
  .object({
    id: RequiredTextSchema,
    version: ScenarioVersionSchema,
    from: RequiredTextSchema,
    to: RequiredTextSchema,
    given: RequiredTextSchema.optional(),
    action: RequiredTextSchema,
    expected: RequiredTextSchema,
  })
  .strict()

const runFields = {
  id: RequiredTextSchema,
  scenarioId: RequiredTextSchema,
  scenarioVersion: ScenarioVersionSchema,
  ranAt: z.iso.datetime({ offset: true, error: 'must be a date and time with a time zone, such as "2026-01-31T09:00:00Z"' }),
  actual: RequiredTextSchema,
  environment: ShotSchema.shape.environment,
  build: ShotSchema.shape.build,
  commit: z
    .string()
    .regex(/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/, 'must be the full commit SHA, as git rev-parse HEAD prints it')
    .optional(),
}

export const ScenarioRunSchema = z.discriminatedUnion('result', [
  z.object({ ...runFields, result: z.literal('passed'), reason: RequiredTextSchema.optional() }).strict(),
  z.object({ ...runFields, result: z.literal('failed'), reason: RequiredTextSchema.optional() }).strict(),
  z.object({ ...runFields, result: z.literal('blocked'), reason: RequiredTextSchema }).strict(),
])

export const ChecksFileSchema = z
  .object({
    $schema: z.string().optional(),
    schemaVersion: z.literal(CHECKS_SCHEMA_VERSION),
    scenarios: z.array(ScenarioSchema),
    runs: z.array(ScenarioRunSchema),
  })
  .strict()

export type Scenario = z.infer<typeof ScenarioSchema>
export type ScenarioRun = z.infer<typeof ScenarioRunSchema>
export type ChecksFile = z.infer<typeof ChecksFileSchema>
