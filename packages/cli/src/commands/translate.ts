import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { parseArgs } from 'node:util'
import {
  describeDefaultLanguage,
  describeTextPath,
  FeatureMapValidationError,
  findUnknownTargets,
  FLOWS_DIR_NAME,
  formatIssue,
  isBlank,
  isKeyedByText,
  LANGUAGES,
  LOCALES_DIR_NAME,
  listEntries,
  loadMapSource,
  mergeLocaleFiles,
  readText,
  resolveTarget,
  writeText,
  type FeatureMapDocument,
  type Language,
  type LocaleFile,
  type OriginalText,
  type ResolvedTarget,
  type TextPath,
} from '@featuremap/schema'
import { requirePath, UsageError, type CliIo } from '../io.js'
import {
  describeTranslationSummary,
  listTextsToTranslate,
  measureTranslations,
  parseLanguage,
  recordOriginal,
  refreshRecord,
  type RecordedText,
} from '../translations.js'

const MAP_FILE = 'map.json'
const ALL_ITEMS = 'all'

type JsonObject = { [key: string]: unknown }

interface Draft {
  file: string
  absolute: string
  root: JsonObject
  content: JsonObject
  before: string
}

function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function openPlace(root: JsonObject, place: readonly string[]): JsonObject {
  return place.reduce<JsonObject>((current, key) => (current[key] ??= {}) as JsonObject, root)
}

async function openDraft({ file, absolute, place }: Pick<LocaleFile, 'file' | 'absolute' | 'place'>): Promise<Draft> {
  const text = await readFile(absolute, 'utf8').catch(() => null)
  const root = (text === null ? {} : JSON.parse(text)) as JsonObject
  const before = JSON.stringify(root)
  return { file, absolute, root, content: openPlace(root, place), before }
}

async function listFlowFiles(root: string): Promise<Map<string, string>> {
  const folder = path.join(root, FLOWS_DIR_NAME)
  const names = (await readdir(folder).catch(() => [])).filter((name) => name.endsWith('.json'))
  const entries = await Promise.all(names.map(async (name) => [(JSON.parse(await readFile(path.join(folder, name), 'utf8')) as { id: string }).id, name] as const))
  return new Map(entries)
}

function removeText(tree: JsonObject, [key = '', ...rest]: TextPath): void {
  if (rest.length === 0) {
    delete tree[key]
    return
  }
  const child = tree[key]
  if (!isObject(child)) return
  removeText(child, rest)
  if (Object.keys(child).length === 0) delete tree[key]
}

function namesItem(request: string, name: string): boolean {
  return request === ALL_ITEMS || name === request || name.startsWith(`${request}.`) || name.startsWith(`${request}[`)
}

interface DraftPlaces {
  find: (path: TextPath) => Draft | undefined
  openFor: (text: OriginalText) => Promise<Draft>
}

async function planDrafts(target: ResolvedTarget, language: Language, document: FeatureMapDocument, files: readonly LocaleFile[]): Promise<{ drafts: Draft[]; places: DraftPlaces }> {
  const drafts = await Promise.all(files.map(openDraft))
  const flowFiles = target.kind === 'directory' ? await listFlowFiles(target.root) : new Map<string, string>()
  const flowOfCard = new Map(document.flows.flatMap(({ id, cards }) => cards.map((card) => [card.id, id] as const)))

  const defaultName = ([kind = '', id = '']: TextPath): string => {
    if (kind === 'flows' || kind === 'cards') return flowFiles.get(kind === 'flows' ? id : (flowOfCard.get(id) ?? '')) ?? MAP_FILE
    return kind === 'stories' || kind === 'replays' ? `${kind}.json` : MAP_FILE
  }
  const holds = (path: TextPath) => (draft: Draft) => {
    const parent = path.reduce<unknown>((tree, key) => (isObject(tree) ? tree[key] : undefined), draft.content)
    return parent !== undefined
  }
  const openFor = async ({ path: textPath }: OriginalText): Promise<Draft> => {
    const owner = textPath.slice(0, 2)
    const home = ['flows', 'cards', 'stories', 'replays'].includes(textPath[0]!) ? drafts.find(holds(owner)) : drafts.find(holds(owner.slice(0, 1)))
    if (home) return home
    const file = target.kind === 'file' ? path.basename(target.entry) : `${LOCALES_DIR_NAME}/${language}/${defaultName(textPath)}`
    const known = drafts.find((draft) => draft.file === file)
    if (known) return known
    const place = target.kind === 'file' ? [LOCALES_DIR_NAME, language] : []
    const draft = await openDraft({ file, absolute: path.join(target.root, file), place })
    drafts.push(draft)
    return draft
  }
  const find = (textPath: TextPath) => {
    const places = drafts.filter(({ content }) => readText(content, textPath) !== undefined)
    return places.find(({ content }) => !isBlank(readText(content, textPath))) ?? places[0]
  }
  return { drafts, places: { find, openFor } }
}

function recordsOf({ content }: Draft): Record<string, RecordedText> {
  return (content.source ??= {}) as Record<string, RecordedText>
}

async function updateLanguage(target: ResolvedTarget, language: Language, document: FeatureMapDocument, files: readonly LocaleFile[], reviewed: readonly string[]) {
  const { drafts, places } = await planDrafts(target, language, document, files)
  const texts = listTextsToTranslate(document)
  const names = new Set(texts.map(({ name }) => name))
  const matched = new Set<string>()
  let added = 0

  for (const original of texts) {
    const { path: textPath, name, text } = original
    let draft = places.find(textPath)
    if (!draft) {
      draft = await places.openFor(original)
      writeText(draft.content, textPath, Array.isArray(text) ? [] : '')
      added += 1
    }
    if (isKeyedByText(textPath)) continue
    const isUntranslated = isBlank(readText(draft.content, textPath))
    const requests = isUntranslated ? [] : reviewed.filter((request) => namesItem(request, name))
    for (const request of requests) matched.add(request)
    const holder = drafts.findLast(({ content }) => isObject(content.source) && content.source[name] !== undefined) ?? draft
    const records = recordsOf(holder)
    const record = records[name]
    records[name] = !record || isUntranslated || requests.length > 0 ? recordOriginal(text) : refreshRecord(record, text)
  }

  const unmatched = reviewed.find((request) => request !== ALL_ITEMS && !matched.has(request))
  if (unmatched !== undefined) throw new UsageError(`featuremap translate: --reviewed "${unmatched}" names no translated text in ${language}. Copy the name from featuremap validate`)

  for (const [index, { content }] of files.entries()) removeUnusedBlanks(drafts[index]!, content, names)
  return { drafts, added }
}

function removeUnusedBlanks({ content }: Draft, parsed: LocaleFile['content'], names: ReadonlySet<string>): void {
  const unused = listBlankEntries(parsed).filter(({ name }) => !names.has(name))
  for (const { path: textPath } of unused) removeText(content, textPath)
  const records = content.source
  if (!isObject(records)) return
  for (const { name } of unused) delete records[name]
  if (Object.keys(records).length === 0) delete content.source
}

function listBlankEntries(locale: LocaleFile['content']) {
  return listEntries(locale)
    .filter(({ text }) => isBlank(text))
    .map(({ path: textPath }) => ({ path: textPath, name: describeTextPath(textPath) }))
}

async function saveDraft({ absolute, root, content, before }: Draft): Promise<boolean> {
  if (JSON.stringify(root) === before) return false
  if (content.source !== undefined) {
    const { source } = content
    delete content.source
    content.source = source
  }
  await mkdir(path.dirname(absolute), { recursive: true })
  await writeFile(absolute, `${JSON.stringify(root, null, 2)}\n`)
  return true
}

function chooseLanguages(requested: readonly string[], document: FeatureMapDocument, files: readonly LocaleFile[]): Language[] {
  const chosen = requested.map((value) => parseLanguage(value, 'translate'))
  const isDefault = chosen.includes(document.meta.lang)
  if (isDefault) throw new UsageError(`featuremap translate: ${describeDefaultLanguage(document.meta.lang)}`)
  const started = LANGUAGES.filter((language) => files.some((file) => file.language === language))
  if (chosen.length === 0 && started.length === 0) {
    const others = LANGUAGES.filter((language) => language !== document.meta.lang)
    throw new UsageError(`featuremap translate: choose the language to start with --lang ${others.join(' or --lang ')}`)
  }
  return chosen.length > 0 ? [...new Set(chosen)] : started
}

export async function translateCommand(args: string[], io: CliIo): Promise<number> {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      lang: { type: 'string', multiple: true, default: [] },
      reviewed: { type: 'string', multiple: true, default: [] },
      json: { type: 'boolean', default: false },
    },
  })
  const location = path.resolve(io.cwd, requirePath(positionals, 'translate'))
  await stat(location).catch(() => {
    throw new UsageError(`featuremap translate: path does not exist: ${location}`)
  })
  const target = await resolveTarget(location)
  const { document, localeFiles } = await loadMapSource(location)
  const { issues } = mergeLocaleFiles(localeFiles)
  if (issues.length > 0) throw new FeatureMapValidationError(issues)
  const languages = chooseLanguages(values.lang, document, localeFiles)
  if (values.reviewed.length > 0 && languages.length > 1) throw new UsageError('featuremap translate: --reviewed needs one --lang')

  const saved: string[] = []
  const addedByLanguage: Partial<Record<Language, number>> = {}
  for (const language of languages) {
    const files = localeFiles.filter((file) => file.language === language)
    const { drafts, added } = await updateLanguage(target, language, document, files, values.reviewed)
    addedByLanguage[language] = added
    for (const draft of drafts) if (await saveDraft(draft)) saved.push(draft.file)
  }

  const after = await loadMapSource(location)
  const status = measureTranslations(document, after.localeFiles.filter(({ language }) => languages.includes(language))) ?? {}
  const unknown = findUnknownTargets(after.localeFiles, document)
  if (values.json) {
    io.stdout(`${JSON.stringify({ saved: [...new Set(saved)], added: addedByLanguage, translations: status, unknown }, null, 2)}\n`)
    return 0
  }
  for (const language of languages) io.stdout(`✓ ${language}: ${addedByLanguage[language]} new texts to translate\n`)
  for (const file of new Set(saved)) io.stdout(`  saved ${file}\n`)
  io.stdout(describeTranslationSummary(status))
  if (unknown.length > 0) {
    io.stderr(`! these translations point to something that is not in the map. Move or delete them:\n${unknown.map((issue) => `    ${formatIssue(issue)}\n`).join('')}`)
  }
  return 0
}
