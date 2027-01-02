import { createHash } from 'node:crypto'
import type { ValidationIssue } from './errors.js'
import { LANGUAGES } from './fields.js'
import { describeDefaultLanguage, validateLocale, type MapText, type TranslatedFile } from './locales.js'
import type { FeatureMapDocument, Language } from './schema.js'

export const LOCALES_DIR_NAME = 'locales'
const FINGERPRINT_LENGTH = 12

export interface LocaleFile extends TranslatedFile {
  absolute: string
  place: readonly string[]
}

export function fingerprintText(text: MapText): string {
  return createHash('sha256').update(JSON.stringify(text)).digest('hex').slice(0, FINGERPRINT_LENGTH)
}

export function toLanguage(name: string): Language | undefined {
  return LANGUAGES.find((language) => language === name)
}

function describeUnusableLanguage(name: string, document: FeatureMapDocument): string | null {
  const language = toLanguage(name)
  if (!language) return `"${name}" is not a supported language (${LANGUAGES.join(', ')})`
  return language === document.meta.lang ? describeDefaultLanguage(language) : null
}

export function checkLanguageFolders(names: readonly string[], document: FeatureMapDocument): ValidationIssue[] {
  return names.flatMap((name) => {
    const message = describeUnusableLanguage(name, document)
    return message ? [{ path: '', message, file: `${LOCALES_DIR_NAME}/${name}` }] : []
  })
}

export function findUnknownTargets(files: readonly LocaleFile[], document: FeatureMapDocument): ValidationIssue[] {
  return files.flatMap(({ content, file, place }) =>
    validateLocale(content, document).map(({ path, message }) => ({ path: [...place, path].join('.'), message, file })),
  )
}
