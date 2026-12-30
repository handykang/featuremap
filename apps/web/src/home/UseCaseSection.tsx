import type { HomeContent } from './content'
import type { Theme } from './entry'
import { FeatureSection, MoreLink } from './FeatureSection'
import { mediaUrl } from './media'
import { ThemedPicture } from './ThemedPicture'

interface UseCaseSectionProps {
  text: HomeContent['useCase']
  theme: Theme
  sampleHref: string
}

const PICTURES = [
  { name: 'map', width: 2256, height: 1480, isThemed: true },
  { name: 'compare', width: 2256, height: 1124, isThemed: false },
  { name: 'storyline', width: 2256, height: 1341, isThemed: false },
] as const

export function UseCaseSection({ text, theme, sampleHref }: UseCaseSectionProps) {
  return (
    <FeatureSection id="use-case" label={text.label} title={text.title} description={text.description}>
      <p className="mb-4 text-sm text-muted-foreground lg:hidden">{text.swipeHint}</p>
      <div className="space-y-14 sm:space-y-20">
        {PICTURES.map(({ name, width, height, isThemed }) => {
          const { title, description, alt, enlarge } = text[name]
          const picture = mediaUrl(isThemed ? `usecase-${name}-${theme}.webp` : `usecase-${name}.webp`)
          return (
            <div key={name}>
              <div className={isThemed ? 'screen-frame' : 'screen-frame bg-white'}>
                <div className="overflow-x-auto">
                  {isThemed ? (
                    <ThemedPicture name={`usecase-${name}`} alt={alt} size={{ width, height }} className="min-w-[980px] rounded-3xl" />
                  ) : (
                    <img src={picture} alt={alt} width={width} height={height} loading="lazy" decoding="async" className="h-auto w-full min-w-[980px] rounded-3xl" />
                  )}
                </div>
              </div>
              <div className="split-text">
                <h3 className="part-title">{title}</h3>
                <div>
                  <p className="body-text">{description}</p>
                  <div className="mt-3"><MoreLink href={picture}>{enlarge}</MoreLink></div>
                </div>
              </div>
            </div>
          )
        })}
        <div className="split-text border-t border-border pt-8">
          <h3 className="part-title">{text.sample.title}</h3>
          <div>
            <p className="body-text">{text.sample.description}</p>
            <div className="mt-3"><MoreLink href={sampleHref}>{text.sample.link}</MoreLink></div>
          </div>
        </div>
      </div>
    </FeatureSection>
  )
}
