import type { Language, Meta } from '@featuremap/schema/browser'
import { createContext, Fragment, useCallback, useContext, type ReactNode } from 'react'
import { formatConditionValue } from '../model/conditions'
import { useViewerText } from './hooks/use-viewer-text'

export interface FallbackTexts {
  language: Language
  untranslated: ReadonlySet<string>
}

const FallbackTextsContext = createContext<FallbackTexts | null>(null)

export const FallbackTextsProvider = FallbackTextsContext.Provider

export function useLangOf(): (text: string | undefined) => Language | undefined {
  const fallback = useContext(FallbackTextsContext)
  return useCallback((text) => (fallback && text !== undefined && fallback.untranslated.has(text) ? fallback.language : undefined), [fallback])
}

export function MapText({ children }: { children: string | undefined }): ReactNode {
  const lang = useLangOf()(children)
  return lang ? <span lang={lang}>{children}</span> : children
}

export function JoinedMapTexts({ texts, separator }: { texts: readonly string[]; separator: string }): ReactNode {
  return texts.map((text, index) => (
    <Fragment key={index}>
      {index > 0 && separator}
      <MapText>{text}</MapText>
    </Fragment>
  ))
}

export function ConditionText({ value, meta }: { value: unknown; meta: Meta }): ReactNode {
  const t = useViewerText()
  const shown = formatConditionValue(value, meta)
  if (shown === null) return t('missingValue')
  if (!Array.isArray(value)) return <MapText>{shown}</MapText>
  return <JoinedMapTexts texts={value.map((key: unknown) => formatConditionValue([key], meta) ?? '')} separator=", " />
}
