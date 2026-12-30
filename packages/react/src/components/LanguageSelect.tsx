import { Languages } from 'lucide-react'
import type { ReactNode } from 'react'
import { useViewerText } from '../lib/hooks/use-viewer-text'
import { cn } from '../lib/utils'
import type { Language } from '../model/viewer-text'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select'

const LANGUAGE_NAME: Record<Language, string> = { ko: '한국어', en: 'English', ja: '日本語' }

export interface LanguageSelectProps {
  languages: readonly Language[]
  language: Language
  onChange: (language: Language) => void
  isNameAlwaysShown?: boolean
  className?: string
}

export function LanguageSelect({ languages, language, onChange, isNameAlwaysShown = false, className }: LanguageSelectProps): ReactNode {
  const t = useViewerText()
  return (
    <Select
      value={language}
      onValueChange={(value) => {
        const picked = languages.find((candidate) => candidate === value)
        if (picked) onChange(picked)
      }}
      className="shrink-0"
    >
      <SelectTrigger
        ariaLabel={`${t('language')}: ${LANGUAGE_NAME[language]}`}
        className={cn('h-8 min-w-[104px] gap-1.5 rounded-lg border-border-strong bg-card px-2 text-[12px] font-semibold shadow-xs', !isNameAlwaysShown && 'max-md:min-w-0 max-md:gap-1', className)}
      >
        <Languages aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
        <SelectValue placeholder={LANGUAGE_NAME[language]} className={isNameAlwaysShown ? undefined : 'max-md:hidden'} />
      </SelectTrigger>
      <SelectContent className="z-50 min-w-[132px] border border-border bg-popover text-popover-foreground shadow-lg">
        {languages.map((candidate) => (
          <SelectItem key={candidate} value={candidate} lang={candidate}>
            {LANGUAGE_NAME[candidate]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
