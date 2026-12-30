import { LANGUAGES, type Language } from '@featuremap/schema/browser'

const LANGUAGE_KEY = 'featuremap:language'

export const PAGE_TEXT: Record<Language, { loading: string; issues: (count: number) => string }> = {
  en: { loading: 'Loading…', issues: (count) => `${count} issue${count === 1 ? '' : 's'} — fix the JSON and save to recover` },
  ko: { loading: '불러오는 중…', issues: (count) => `문제 ${count}개: JSON을 고치고 저장하면 다시 보입니다` },
  ja: { loading: '読み込み中…', issues: (count) => `問題 ${count}件: JSONを直して保存すると再表示されます` },
}

export function pageLanguage(): Language {
  return LANGUAGES.find((language) => language === document.documentElement.lang) ?? 'en'
}

export function readSavedLanguage(): string | null {
  try {
    return window.localStorage.getItem(LANGUAGE_KEY)
  } catch {
    return null
  }
}

export function saveLanguage(language: Language): void {
  try {
    window.localStorage.setItem(LANGUAGE_KEY, language)
  } catch {
    return
  }
}
