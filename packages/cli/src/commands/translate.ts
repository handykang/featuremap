import { stat } from 'node:fs/promises'
import path from 'node:path'
import { parseArgs } from 'node:util'
import {
  describeDefaultLanguage,
  describeTextPath,
  FeatureMapValidationError,
  findUnknownTargets,
  formatIssue,
  isBlank,
  isKeyedByText,
  LANGUAGES,
  listEntries,
  loadMapSource,
  mergeLocaleFiles,
  readText,
  resolveTarget,
  writeText,
  type FeatureMapDocument,
  type Language,
  type LocaleFile,
  type ResolvedTarget,
  type TextPath,
} from '@featuremap/schema'
import { isObject, planDrafts, removeText, saveDraft, type Draft } from '../locale-drafts.js'
import { withMapLock } from '../capture/map-lock.js'
import { requirePath, UsageError, type CliIo } from '../io.js'
import {
  describeDefaultImages,
  describeTranslationSummary,
  listTextsToTranslate,
  measureTranslations,
  parseLanguage,
  recordOriginal,
  refreshRecord,
  type RecordedText,
} from '../translations.js'

interface TranslateOptions {
  lang: string[]
  reviewed: string[]
  json: boolean
}

const ALL_ITEMS = 'all'

function namesItem(request: string, name: string): boolean {
  return request === ALL_ITEMS || name === request || name.startsWith(`${request}.`) || name.startsWith(`${request}[`)
}

function recordsOf({ content }: Draft): Record<string, RecordedText> {
  return (content.source ??= {}) as Record<string, RecordedText>
}

async function updateLanguage(target: ResolvedTarget, language: Language, document: FeatureMapDocument, files: readonly LocaleFile[], reviewed: readonly string[]) {
  const { drafts, places } = await planDrafts(target, language, document, files)
  const texts = listTextsToTranslate(document, files)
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

async function updateTranslations(target: ResolvedTarget, location: string, values: TranslateOptions, io: CliIo): Promise<number> {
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
  for (const language of languages) io.stdout(describeDefaultImages(document, after.localeFiles, language))
  if (unknown.length > 0) {
    io.stderr(`! these translations point to something that is not in the map. Move or delete them:\n${unknown.map((issue) => `    ${formatIssue(issue)}\n`).join('')}`)
  }
  return 0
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
  return withMapLock(target.entry, () => updateTranslations(target, location, values, io))
}
