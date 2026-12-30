import { LANGUAGES, type Language } from '@featuremap/schema/browser'
import type { ViewerLinkState } from '@featuremap/react'
import { CHOSEN_LANGUAGE_PARAM, demoLanguage, type HomeVisit } from './home/entry'

function parseDemoLanguage(value: string | null): Language | null {
  const primary = value?.toLowerCase().split(/[-_]/)[0]
  return LANGUAGES.find((language) => language === primary) ?? null
}

export function chosenDemoLanguage({ search, savedLanguage }: Pick<HomeVisit, 'search' | 'savedLanguage'>): Language | null {
  return parseDemoLanguage(new URLSearchParams(search).get(CHOSEN_LANGUAGE_PARAM)) ?? parseDemoLanguage(savedLanguage)
}

const HOME_HREF = { en: '../?lang=en', ko: '../ko/?lang=ko' }

export function homeHrefFor(chosen: Language | null, browserLanguages: readonly string[]): string {
  return HOME_HREF[demoLanguage({ search: '', savedLanguage: chosen, browserLanguages })]
}

export function withoutUnchosenLanguage(href: string, { language }: Pick<ViewerLinkState, 'language'>, chosen: Language | null): string {
  if (language || chosen) return href
  const url = new URL(href)
  url.searchParams.delete(CHOSEN_LANGUAGE_PARAM)
  return url.toString()
}
