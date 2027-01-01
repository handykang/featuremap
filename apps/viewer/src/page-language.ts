import { LANGUAGES, type Language } from '@featuremap/schema/browser'

const LANGUAGE_KEY = 'featuremap:language'

interface PageText {
  loading: string
  unreachable: string
  retry: string
  issues: (count: number) => string
}

export const PAGE_TEXT: Record<Language, PageText> = {
  en: {
    loading: 'Loading…',
    unreachable: 'The map could not be loaded',
    retry: 'Try again',
    issues: (count) => `${count} issue${count === 1 ? '' : 's'} — fix the JSON and save to recover`,
  },
  ko: {
    loading: '불러오는 중…',
    unreachable: '지도를 불러오지 못했습니다',
    retry: '다시 시도',
    issues: (count) => `문제 ${count}개: JSON을 고치고 저장하면 다시 보입니다`,
  },
  ja: {
    loading: '読み込み中…',
    unreachable: 'マップを読み込めませんでした',
    retry: '再試行',
    issues: (count) => `問題 ${count}件: JSONを直して保存すると再表示されます`,
  },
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
