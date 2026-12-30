import { LANGUAGES, type Language } from '@featuremap/schema/browser'
import { useLocale } from '../i18n'

export function useLanguage(): Language {
  const { locale } = useLocale()
  return LANGUAGES.find((language) => language === locale) ?? 'en'
}
