import { listMapLanguages, type FeatureMapDocument, type Language } from '@featuremap/schema/browser'

export interface ViewerLanguage {
  language: Language
  choices: readonly Language[]
}

const NO_CHOICE: readonly Language[] = []

export function resolveViewerLanguage(document: FeatureMapDocument, requested: string | null | undefined): ViewerLanguage {
  const languages = listMapLanguages(document)
  const language = languages.find((candidate) => candidate === requested) ?? document.meta.lang
  return { language, choices: languages.length > 1 ? languages : NO_CHOICE }
}
