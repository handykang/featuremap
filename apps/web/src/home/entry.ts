export type Language = 'en' | 'ko'
export type Theme = 'light' | 'dark'

export const LANGUAGE_KEY = 'featuremap:language'
export const THEME_KEY = 'featuremap:theme'
export const CHOSEN_LANGUAGE_PARAM = 'lang'

const VIEWER_PARAMS = [
  'dataset',
  'flow',
  'card',
  'view',
  'v',
  'version',
  'diff',
  'base',
  'story',
  'storyview',
  'replay',
  'theme',
  'cmdk',
]

export interface HomeVisit {
  page: Language
  search: string
  hash: string
  browserLanguages: readonly string[]
  savedLanguage: string | null
}

export function parseLanguage(value: string | null | undefined): Language | null {
  const primary = value?.toLowerCase().split(/[-_]/)[0]
  return primary === 'en' || primary === 'ko' ? primary : null
}

export function parseTheme(value: string | null): Theme | null {
  return value === 'light' || value === 'dark' ? value : null
}

function firstSupportedLanguage(languages: readonly string[]): Language {
  for (const language of languages) {
    const supported = parseLanguage(language)
    if (supported) return supported
  }
  return 'en'
}

type DemoVisit = Pick<HomeVisit, 'search' | 'browserLanguages' | 'savedLanguage'>

export function demoLanguage({ search, browserLanguages, savedLanguage }: DemoVisit): Language {
  return (
    parseLanguage(new URLSearchParams(search).get(CHOSEN_LANGUAGE_PARAM)) ??
    parseLanguage(savedLanguage) ??
    firstSupportedLanguage(browserLanguages)
  )
}

export function resolveRedirect({ page, search, hash, browserLanguages, savedLanguage }: HomeVisit): string | null {
  const root = page === 'ko' ? '../' : './'
  const params = new URLSearchParams(search)
  if (VIEWER_PARAMS.some((name) => params.has(name))) return `${root}demo/${search}${hash}`
  const chosen = parseLanguage(params.get(CHOSEN_LANGUAGE_PARAM))
  const preferred = page === 'ko' ? page : (parseLanguage(savedLanguage) ?? firstSupportedLanguage(browserLanguages))
  const language = chosen ?? preferred
  if (language === page) return null
  return `${root}${language === 'ko' ? 'ko/' : ''}${search}${hash}`
}
