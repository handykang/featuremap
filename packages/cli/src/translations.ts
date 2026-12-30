import {
  describeTextPath,
  fingerprintText,
  isBlank,
  isKeyedByText,
  isSameText,
  LANGUAGES,
  listMapLanguages,
  listOriginals,
  listTranslations,
  mergeLocaleFiles,
  readText,
  type FeatureMapDocument,
  type Language,
  type LocaleFile,
  type MapText,
  type OriginalText,
  type TextPath,
} from '@featuremap/schema'
import { UsageError } from './io.js'

export interface TranslationNote {
  item: string
  file?: string
}

export interface LanguageStatus {
  texts: number
  translated: number
  missing: TranslationNote[]
  changed: TranslationNote[]
  unrecorded: TranslationNote[]
}

export type TranslationStatus = Partial<Record<Language, LanguageStatus>>

function isListOfFunctionNames({ path, text }: OriginalText): boolean {
  return path.at(-1) === 'guards' && [text].flat().every((guard) => /^[\w$.:/()-]*$/.test(guard as string))
}

export function listTextsToTranslate(document: FeatureMapDocument, files: readonly LocaleFile[]): OriginalText[] {
  const isStarted = ({ path }: OriginalText) => files.some(({ content }) => !isBlank(readText(content, path)))
  return [...listOriginals(document).values()].filter((original) => original.kind === 'text' && (!isListOfFunctionNames(original) || isStarted(original)))
}

function measureLanguage(document: FeatureMapDocument, files: readonly LocaleFile[], language: Language): LanguageStatus {
  const texts = listTextsToTranslate(document, files)
  const { locales } = mergeLocaleFiles(files)
  const locale = locales[language] ?? {}
  const records = locale.source ?? {}
  const fileOf = (path: TextPath) => files.find(({ content }) => readText(content, path) !== undefined)?.file
  const noteOf = ({ path, name }: Pick<OriginalText, 'path' | 'name'>): TranslationNote => {
    const file = fileOf(path)
    return { item: name, ...(file ? { file } : {}) }
  }
  const isTranslated = ({ path }: OriginalText) => !isBlank(readText(locale, path))
  const translated = texts.filter(isTranslated)
  const known = new Set(texts.map(({ name }) => name))
  const withoutOriginal = listTranslations(locale)
    .filter(({ path }) => path.at(-1) !== 'image' || path[2] !== 'views')
    .map(({ path }) => ({ path, name: describeTextPath(path) }))
    .filter(({ name }) => !known.has(name))
  const recordable = translated.filter(({ path }) => !isKeyedByText(path))
  return {
    texts: texts.length,
    translated: translated.length,
    missing: texts.filter((text) => !isTranslated(text)).map(noteOf),
    changed: [
      ...recordable.filter(({ name, text }) => records[name] && records[name].fingerprint !== fingerprintText(text)),
      ...withoutOriginal,
    ].map(noteOf),
    unrecorded: recordable.filter(({ name }) => !records[name]).map(noteOf),
  }
}

export function measureTranslations(document: FeatureMapDocument, files: readonly LocaleFile[]): TranslationStatus | undefined {
  if (files.length === 0) return undefined
  return Object.fromEntries(
    LANGUAGES.flatMap((language) => {
      const own = files.filter((file) => file.language === language)
      return own.length > 0 ? [[language, measureLanguage(document, own, language)]] : []
    }),
  )
}

const MOST_ITEMS_SHOWN = 20

export function describeTranslationSummary(status: TranslationStatus): string {
  return Object.entries(status)
    .map(([language, { texts, translated, missing, changed, unrecorded }]) => {
      const parts = [
        `${translated} of ${texts} texts translated`,
        ...(missing.length > 0 ? [`${missing.length} missing`] : []),
        ...(changed.length > 0 ? [`${changed.length} to check, the original changed`] : []),
        ...(unrecorded.length > 0 ? [`${unrecorded.length} without a record of the original (run featuremap translate)`] : []),
      ]
      return `translations ${language}: ${parts.join('; ')}\n`
    })
    .join('')
}

function describeNotes(heading: string, notes: readonly TranslationNote[]): string {
  if (notes.length === 0) return ''
  const lines = notes.slice(0, MOST_ITEMS_SHOWN).map(({ item, file }) => `    ${file ? `${file}: ` : ''}${item}\n`)
  const hidden = notes.length - MOST_ITEMS_SHOWN
  return `! ${heading}\n${lines.join('')}${hidden > 0 ? `    and ${hidden} more (--json lists them all)\n` : ''}`
}

export function describeTranslationWarnings(status: TranslationStatus): string {
  return Object.entries(status)
    .map(
      ([language, { missing, changed }]) =>
        describeNotes(`${language}: the original of these changed after they were translated:`, changed) +
        describeNotes(`${language}: these have no translation, so the default language is shown:`, missing),
    )
    .join('')
}

export function describeDefaultImages(document: FeatureMapDocument, files: readonly LocaleFile[], language: Language): string {
  const { cards = {} } = mergeLocaleFiles(files).locales[language] ?? {}
  const isDefaultShown = ({ path: [, card = '', , column = ''] }: OriginalText) => {
    const view = cards[card]?.views?.[column]
    return isBlank(view?.image) && !view?.sameAsDefault
  }
  const images = [...listOriginals(document).values()].filter(({ kind }) => kind === 'image')
  const shown = images.filter(isDefaultShown).length
  if (shown === 0) return ''
  return `  ${shown} of ${images.length} images are still the ${document.meta.lang} ones. To show ${language} screenshots, run featuremap capture <path> --lang ${language}, or write "views": { "<column>": { "image": "…" } } on a card\n`
}

export function parseLanguage(value: string, command: string): Language {
  const language = LANGUAGES.find((candidate) => candidate === value)
  if (!language) throw new UsageError(`featuremap ${command}: --lang must be one of ${LANGUAGES.join(', ')} (got "${value}")`)
  return language
}

export function chooseMapLanguage(value: string | undefined, document: FeatureMapDocument, command: string): Language {
  if (value === undefined) return document.meta.lang
  const language = parseLanguage(value, command)
  const known = listMapLanguages(document)
  if (!known.includes(language)) throw new UsageError(`featuremap ${command}: this map has no "${language}" (it has ${known.join(', ')})`)
  return language
}

export interface RecordedText {
  text: MapText
  fingerprint: string
  previous?: MapText
}

export function recordOriginal(text: MapText): RecordedText {
  return { text, fingerprint: fingerprintText(text) }
}

export function refreshRecord(record: RecordedText, text: MapText): RecordedText {
  if (record.fingerprint === fingerprintText(text)) return recordOriginal(text)
  if (isSameText(record.text, text)) return record
  const wasTranslatedFrom = record.fingerprint === fingerprintText(record.text) ? record.text : record.previous
  return { text, fingerprint: record.fingerprint, ...(wasTranslatedFrom === undefined ? {} : { previous: wasTranslatedFrom }) }
}
