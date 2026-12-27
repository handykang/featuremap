import { CHOSEN_LANGUAGE_PARAM, LANGUAGE_KEY, parseLanguage, resolveRedirect } from './entry'
import { readSaved, save } from './storage'
import { currentTheme, paintTheme } from './theme'

const { search, hash, pathname } = window.location
const redirect = resolveRedirect({
  page: parseLanguage(document.documentElement.lang) ?? 'en',
  search,
  hash,
  browserLanguages: navigator.languages ?? [navigator.language],
  savedLanguage: readSaved(LANGUAGE_KEY),
})

if (redirect) {
  window.location.replace(redirect)
} else {
  const params = new URLSearchParams(search)
  const chosen = parseLanguage(params.get(CHOSEN_LANGUAGE_PARAM))
  if (chosen) {
    save(LANGUAGE_KEY, chosen)
    params.delete(CHOSEN_LANGUAGE_PARAM)
    const rest = params.toString()
    window.history.replaceState(null, '', `${pathname}${rest ? `?${rest}` : ''}${hash}`)
  }
  paintTheme(currentTheme())
}
