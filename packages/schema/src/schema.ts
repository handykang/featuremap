import { z } from 'zod'

export const SCHEMA_VERSION = '1.0'

const versionPattern = /^[A-Za-z0-9][A-Za-z0-9._-]*$/
const datePattern = /^\d{4}-\d{2}-\d{2}$/
const notAnAddressPattern = /^(?![\s\S]*:\/\/)/
const shortFingerprintPattern = /^[0-9a-f]{12}$/
const fingerprintPattern = /^sha256:[0-9a-f]{64}$/

export const VersionLabelSchema = z
  .string()
  .regex(versionPattern, 'must start with a letter or digit and contain only letters, digits, ".", "_" or "-"')

const KeySchema = z.string().min(1)
const TextSchema = z.string().min(1)
const SchemaRefSchema = z.string().optional()
const DateSchema = z.string().regex(datePattern, 'must be YYYY-MM-DD')

export const ColumnKindSchema = z.enum(['figma', 'web', 'app', 'image'])
export const FrameSchema = z.enum(['desktop', 'tablet', 'mobile', 'phone'])
export const LangSchema = z.enum(['ko', 'en', 'ja'])
export const LifecycleStatusSchema = z.enum(['active', 'draft', 'deprecated'])
export const CardKindSchema = z.enum(['screen', 'guide'])
export const ShotSourceSchema = z.enum(['capture', 'manual', 'design'])
export const VerificationSchema = z.enum(['unchecked', 'verified', 'rejected'])
export const AudienceToneSchema = z.enum(['neutral', 'sky', 'violet', 'emerald', 'amber', 'rose'])

export const ColumnSchema = z
  .object({
    key: KeySchema,
    label: TextSchema,
    short: z.string().optional(),
    kind: ColumnKindSchema,
    frame: FrameSchema.optional(),
  })
  .strict()

export const AudienceSchema = z
  .object({
    label: TextSchema,
    tone: AudienceToneSchema.optional(),
  })
  .strict()

export const MetaSchema = z
  .object({
    name: TextSchema,
    lang: LangSchema.default('en'),
    frame: FrameSchema,
    currentVersion: VersionLabelSchema,
    columns: z.array(ColumnSchema).min(1),
    surfaces: z.array(KeySchema).optional(),
    audiences: z.record(KeySchema, AudienceSchema).default({}),
    staleAfterDays: z.number().int().positive().default(30),
  })
  .strict()

export const LifecycleSchema = z
  .object({
    since: VersionLabelSchema.optional(),
    updatedIn: VersionLabelSchema.optional(),
    deprecatedIn: VersionLabelSchema.optional(),
    status: LifecycleStatusSchema.optional(),
  })
  .strict()

export const ConditionsSchema = z
  .object({
    who: z.array(KeySchema).optional(),
    when: TextSchema.optional(),
    where: TextSchema.optional(),
    what: TextSchema.optional(),
    why: TextSchema.optional(),
    how: TextSchema.optional(),
    ifBlocked: TextSchema.optional(),
  })
  .strict()

export const CONDITION_FIELDS = ['who', 'when', 'where', 'what', 'why', 'how', 'ifBlocked'] as const

export const ShotSchema = z
  .object({
    source: ShotSourceSchema.optional(),
    environment: TextSchema.regex(notAnAddressPattern, 'must be a name such as "staging", not an address').optional(),
    build: TextSchema.optional(),
    capturedAt: DateSchema.optional(),
    verification: VerificationSchema.optional(),
    masked: z.boolean().optional(),
    fingerprint: z.string().regex(fingerprintPattern, 'must be "sha256:" and 64 hexadecimal digits').optional(),
  })
  .strict()

export const ViewSchema = z
  .object({
    image: z.string().optional(),
    checkedAt: DateSchema.optional(),
    path: z.string().optional(),
    node: z.string().optional(),
    note: z.string().optional(),
    text: z.string().optional(),
    shot: ShotSchema.optional(),
  })
  .strict()

export const AgentSchema = z
  .object({
    routes: z.array(z.string().min(1)).optional(),
    codeRefs: z.array(z.string().min(1)).optional(),
    guards: z.array(z.string().min(1)).optional(),
    testRefs: z.array(z.string().min(1)).optional(),
  })
  .strict()

export const AGENT_FIELDS = ['routes', 'codeRefs', 'guards', 'testRefs'] as const
export const LIFECYCLE_FIELDS = ['since', 'updatedIn', 'deprecatedIn', 'status'] as const

export const PositionSchema = z
  .object({
    col: z.number().int().nonnegative(),
    row: z.number().int().nonnegative(),
  })
  .strict()

export const CardSchema = z
  .object({
    id: KeySchema,
    code: z.string().optional(),
    title: TextSchema,
    subtitle: z.string().optional(),
    kind: CardKindSchema.optional(),
    cover: KeySchema.optional(),
    note: z.string().optional(),
    keywords: z.array(z.string()).optional(),
    surface: KeySchema.optional(),
    position: PositionSchema.optional(),
    lifecycle: LifecycleSchema.optional(),
    conditions: ConditionsSchema.optional(),
    views: z.record(KeySchema, ViewSchema.nullable()).optional(),
    agent: AgentSchema.optional(),
  })
  .strict()

export const EdgeSchema = z
  .object({
    from: KeySchema,
    to: KeySchema,
    label: z.string().optional(),
    surface: KeySchema.optional(),
  })
  .strict()

export const FlowUseSchema = z
  .object({
    id: KeySchema,
    flow: KeySchema,
    subtitle: z.string().optional(),
    enter: KeySchema.optional(),
    exit: KeySchema.optional(),
    position: PositionSchema.optional(),
  })
  .strict()

export const USE_FIELDS = ['flow', 'subtitle', 'enter', 'exit', 'position'] as const

export const FlowSchema = z
  .object({
    id: KeySchema,
    title: TextSchema,
    subtitle: z.string().optional(),
    group: z.string().optional(),
    starts: z.array(KeySchema).min(1).optional(),
    cards: z.array(CardSchema),
    uses: z.array(FlowUseSchema).optional(),
    edges: z.array(EdgeSchema).default([]),
  })
  .strict()

export const SnapshotBodySchema = z
  .object({
    flows: z.array(FlowSchema),
  })
  .strict()

export const VersionEntrySchema = z
  .object({
    version: VersionLabelSchema,
    releasedAt: DateSchema.optional(),
    title: z.string().optional(),
    summary: z.string().optional(),
    snapshot: z.union([z.string().min(1), SnapshotBodySchema]).optional(),
  })
  .strict()

const SecondsSchema = z.number().nonnegative()
const ScreenFractionSchema = z.number().min(0).max(1)
const actionPlace = { at: SecondsSchema, x: ScreenFractionSchema, y: ScreenFractionSchema }

export const ReplayActionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('click'), ...actionPlace }).strict(),
  z.object({ type: z.literal('type'), ...actionPlace, until: SecondsSchema, value: z.string() }).strict(),
  z.object({ type: z.literal('choose-files'), ...actionPlace, files: z.array(TextSchema).min(1) }).strict(),
])

export const ReplayStepSchema = z
  .object({
    card: KeySchema,
    title: TextSchema,
    startsAt: SecondsSchema,
    endsAt: SecondsSchema,
    action: ReplayActionSchema,
  })
  .strict()

export const ReplaySchema = z
  .object({
    id: KeySchema,
    title: TextSchema,
    video: TextSchema,
    size: z.object({ width: z.number().int().positive(), height: z.number().int().positive() }).strict(),
    recordedAt: DateSchema.optional(),
    steps: z.array(ReplayStepSchema).min(1),
  })
  .strict()

export const StoryStepSchema = z
  .object({
    card: KeySchema,
    column: KeySchema.optional(),
  })
  .strict()

export const StorySchema = z
  .object({
    id: KeySchema,
    title: TextSchema,
    subtitle: z.string().optional(),
    steps: z.array(StoryStepSchema).min(1),
  })
  .strict()

const TranslationSchema = z.string()

const LocaleViewSchema = z
  .object({
    image: z.string().optional(),
    sameAsDefault: z.literal(true).optional(),
    checkedAt: DateSchema.optional(),
    shot: ShotSchema.optional(),
    note: TranslationSchema.optional(),
    text: TranslationSchema.optional(),
  })
  .strict()

export const TEXT_CONDITION_FIELDS = ['when', 'where', 'what', 'why', 'how', 'ifBlocked'] as const

export const OriginalSchema = z
  .object({
    text: z.union([z.string(), z.array(z.string())]),
    fingerprint: z.string().regex(shortFingerprintPattern, 'must be 12 hexadecimal digits'),
    previous: z.union([z.string(), z.array(z.string())]).optional(),
  })
  .strict()

export const LocaleSchema = z
  .object({
    meta: z
      .object({
        name: TranslationSchema.optional(),
        columns: z.record(KeySchema, z.object({ label: TranslationSchema.optional(), short: TranslationSchema.optional() }).strict()).optional(),
        audiences: z.record(KeySchema, z.object({ label: TranslationSchema.optional() }).strict()).optional(),
      })
      .strict()
      .optional(),
    groups: z.record(KeySchema, TranslationSchema).optional(),
    flows: z
      .record(
        KeySchema,
        z
          .object({
            title: TranslationSchema.optional(),
            subtitle: TranslationSchema.optional(),
            uses: z.record(KeySchema, z.object({ subtitle: TranslationSchema.optional() }).strict()).optional(),
            edges: z.record(KeySchema, z.record(KeySchema, z.record(KeySchema, TranslationSchema))).optional(),
          })
          .strict(),
      )
      .optional(),
    cards: z
      .record(
        KeySchema,
        z
          .object({
            title: TranslationSchema.optional(),
            subtitle: TranslationSchema.optional(),
            note: TranslationSchema.optional(),
            keywords: z.array(z.string()).optional(),
            conditions: z.partialRecord(z.enum(TEXT_CONDITION_FIELDS), TranslationSchema).optional(),
            agent: z.object({ guards: z.array(z.string()).optional() }).strict().optional(),
            views: z.record(KeySchema, LocaleViewSchema).optional(),
          })
          .strict(),
      )
      .optional(),
    stories: z.record(KeySchema, z.object({ title: TranslationSchema.optional(), subtitle: TranslationSchema.optional() }).strict()).optional(),
    replays: z
      .record(
        KeySchema,
        z
          .object({ title: TranslationSchema.optional(), steps: z.record(KeySchema, z.record(KeySchema, TranslationSchema)).optional() })
          .strict(),
      )
      .optional(),
    versions: z
      .record(VersionLabelSchema, z.object({ title: TranslationSchema.optional(), summary: TranslationSchema.optional() }).strict())
      .optional(),
    source: z.record(z.string(), OriginalSchema).optional(),
  })
  .strict()

export const LocalesSchema = z.partialRecord(LangSchema, LocaleSchema)

export const FeatureMapDocumentSchema = z
  .object({
    $schema: SchemaRefSchema,
    schemaVersion: z.literal(SCHEMA_VERSION),
    meta: MetaSchema,
    versions: z.array(VersionEntrySchema).default([]),
    flows: z.array(FlowSchema),
    replays: z.array(ReplaySchema).optional(),
    stories: z.array(StorySchema).optional(),
    locales: LocalesSchema.optional(),
  })
  .strict()

export const FeatureMapConfigSchema = z
  .object({
    $schema: SchemaRefSchema,
    schemaVersion: z.literal(SCHEMA_VERSION),
    meta: MetaSchema,
    versions: z.array(VersionEntrySchema).default([]),
  })
  .strict()

export const FlowFileSchema = FlowSchema.extend({ $schema: SchemaRefSchema }).strict()

export const ReplayFileSchema = ReplaySchema.extend({ $schema: SchemaRefSchema }).strict()

export const StoryFileSchema = StorySchema.extend({ $schema: SchemaRefSchema }).strict()

export const LocaleFileSchema = LocaleSchema.extend({ $schema: SchemaRefSchema }).strict()

export const SnapshotFileSchema = z
  .object({
    $schema: SchemaRefSchema,
    schemaVersion: z.literal(SCHEMA_VERSION),
    version: VersionLabelSchema,
    flows: z.array(FlowSchema),
  })
  .strict()

export type Column = z.infer<typeof ColumnSchema>
export type Meta = z.infer<typeof MetaSchema>
export type Lifecycle = z.infer<typeof LifecycleSchema>
export type Conditions = z.infer<typeof ConditionsSchema>
export type View = z.infer<typeof ViewSchema>
export type Agent = z.infer<typeof AgentSchema>
export type Card = z.infer<typeof CardSchema>
export type Edge = z.infer<typeof EdgeSchema>
export type FlowUse = z.infer<typeof FlowUseSchema>
export type Flow = z.infer<typeof FlowSchema>
export type ReplayAction = z.infer<typeof ReplayActionSchema>
export type ReplayStep = z.infer<typeof ReplayStepSchema>
export type Replay = z.infer<typeof ReplaySchema>
export type StoryStep = z.infer<typeof StoryStepSchema>
export type Story = z.infer<typeof StorySchema>
export type Original = z.infer<typeof OriginalSchema>
export type LocaleView = z.infer<typeof LocaleViewSchema>
export type Locale = z.infer<typeof LocaleSchema>
export type Locales = z.infer<typeof LocalesSchema>
export type Language = z.infer<typeof LangSchema>
export type VersionEntry = z.infer<typeof VersionEntrySchema>
export type FeatureMapDocument = z.infer<typeof FeatureMapDocumentSchema>
export type FeatureMapConfig = z.infer<typeof FeatureMapConfigSchema>
export type SnapshotFile = z.infer<typeof SnapshotFileSchema>
export type ConditionField = (typeof CONDITION_FIELDS)[number]
