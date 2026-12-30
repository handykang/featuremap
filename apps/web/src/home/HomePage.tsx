import { LocaleProvider } from '@featuremap/react/lib/i18n'
import { ThemeProvider } from '@featuremap/react/lib/theme'
import { BeforeAfterSlider } from '@featuremap/react/ui/before-after-slider'
import { CopyButton } from '@featuremap/react/ui/copy-button'
import { ThemeToggle } from '@featuremap/react/ui/theme-toggle'
import { Layers } from 'lucide-react'
import { CommentExample } from './CommentExample'
import { COMMENT_EXAMPLE_URL, HOME_CONTENT, INSTALL_COMMANDS, REPOSITORY_URL, type HomeContent } from './content'
import { CHOSEN_LANGUAGE_PARAM, type Language, type Theme } from './entry'
import { FeatureSection, MoreLink } from './FeatureSection'
import { mediaUrl } from './media'
import { ReplayVideo } from './ReplayVideo'
import { Terminal } from './Terminal'
import { ThemedPicture } from './ThemedPicture'
import { UseCaseSection } from './UseCaseSection'
import { useHomeTheme } from './use-home-theme'

const ROOT_FROM: Record<Language, string> = { en: './', ko: '../' }

function demoLinks(language: Language, theme: Theme) {
  const link = (query: string) => {
    const params = [query, theme === 'dark' ? 'theme=dark' : '', `${CHOSEN_LANGUAGE_PARAM}=${language}`].filter(Boolean)
    return `${ROOT_FROM[language]}demo/?${params.join('&')}`
  }
  return {
    start: link(''),
    replay: link('replay=date-organize'),
    compare: link('card=landing&diff=1.1.0'),
    story: link('story=landing&story=date-result&story=date-folders&storyview=1'),
    chulgang: link('dataset=chulgang'),
  }
}

function Header({ text, demo }: { text: HomeContent; demo: string }) {
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/85 backdrop-blur-xl">
      <div className="page-width flex h-15 items-center gap-5">
        <a href="./" className="flex items-center gap-2.5 font-semibold tracking-tight">
          <span className="flex size-7 items-center justify-center rounded-lg bg-foreground text-background">
            <Layers aria-hidden="true" className="size-4" />
          </span>
          featuremap
        </a>
        <nav aria-label={text.nav.label} className="ml-4 hidden gap-6 text-sm text-muted-foreground md:flex">
          <a href="#map" className="hover:text-foreground">{text.nav.features}</a>
          <a href="#start" className="hover:text-foreground">{text.nav.start}</a>
          <a href={REPOSITORY_URL} className="hover:text-foreground">GitHub</a>
        </nav>
        <div className="ml-auto flex items-center gap-1 sm:gap-2">
          <a
            href={text.otherLanguage.href}
            hrefLang={text.otherLanguage.language}
            lang={text.otherLanguage.language}
            className="quiet-button"
          >
            {text.otherLanguage.label}
          </a>
          <ThemeToggle variant="circle" start="top-right" labels={text.theme} className="quiet-button w-10 px-0" iconClassName="size-4" />
          <a href={demo} className="solid-button ml-1 h-9 px-4 text-[13px]">{text.nav.demo}</a>
        </div>
      </div>
    </header>
  )
}

function HomeSections({ language, theme }: { language: Language; theme: Theme }) {
  const text = HOME_CONTENT[language]
  const demo = demoLinks(language, theme)
  const { capture, conditions, agent } = text.more
  return (
    <>
      <a href="#content" className="skip-link">{text.skipToContent}</a>
      <Header text={text} demo={demo.start} />
      <main id="content" tabIndex={-1} className="page-width outline-none">
        <div className="pt-14 pb-11 sm:pt-20 sm:pb-14">
          <h1 className="hero-title">
            {text.hero.title.map((line) => <span key={line} className="block">{line}</span>)}
          </h1>
          <p className="lead mt-6 max-w-[620px] text-balance sm:mt-8 sm:text-xl">{text.hero.description}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <a href={demo.start} className="solid-button h-12 px-6">{text.hero.demo}</a>
            <a href={REPOSITORY_URL} className="line-button h-12 px-6">{text.hero.github}</a>
          </div>
        </div>
        <ReplayVideo language={language} theme={theme} text={text.replayVideo} />

        <FeatureSection id="map" label={text.map.label} title={text.map.title} description={text.map.description} action={<MoreLink href={demo.start}>{text.map.link}</MoreLink>}>
          <div className="screen-frame">
            <ThemedPicture name={`map-${language}`} alt={text.map.alt} size={{ width: 2880, height: 1720 }} phoneSize={{ width: 780, height: 1200 }} />
          </div>
        </FeatureSection>

        <FeatureSection id="replay" label={text.replay.label} title={text.replay.title} description={text.replay.description} action={<MoreLink href={demo.replay}>{text.replay.link}</MoreLink>}>
          <div className="grid items-center gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-16">
            <div className="screen-frame w-full max-w-[460px] max-lg:mx-auto">
              <ThemedPicture name={`typing-${language}`} alt={text.replay.alt} size={{ width: 1080, height: 1350 }} />
            </div>
            <div className="min-w-0">
              <h3 className="part-title">{text.replay.videoTitle}</h3>
              <p className="body-text mt-3">{text.replay.videoDescription}</p>
              <Terminal lines={text.replay.terminal} className="mt-6" />
              <p className="mt-4 text-sm text-muted-foreground">{text.replay.videoNote}</p>
            </div>
          </div>
        </FeatureSection>

        <FeatureSection id="compare" label={text.compare.label} title={text.compare.title} description={text.compare.description} action={<MoreLink href={demo.compare}>{text.compare.link}</MoreLink>}>
          <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_400px]">
            <BeforeAfterSlider
              labels={text.compare.slider}
              className="screen-frame aspect-[8/5] [&>[aria-hidden]>span]:top-auto [&>[aria-hidden]>span]:bottom-3"
              before={<img src={mediaUrl('landing-before.webp')} alt={text.compare.beforeAlt} width={1120} height={700} loading="lazy" draggable={false} className="size-full object-cover object-top" />}
              after={<img src={mediaUrl(`landing-${language}.webp`)} alt={text.compare.afterAlt} width={1120} height={700} loading="lazy" draggable={false} className="size-full object-cover object-top" />}
            />
            <div className="screen-frame w-full max-lg:mx-auto max-lg:max-w-[460px]">
              <ThemedPicture name={`changes-${language}`} alt={text.compare.changesAlt} size={{ width: 934, height: 1080 }} />
            </div>
          </div>
        </FeatureSection>

        <FeatureSection id="pull-request" label={text.pullRequest.label} title={text.pullRequest.title}>
          <div className="space-y-14 sm:space-y-20">
            <div>
              <div className="screen-frame bg-white">
                <img src={mediaUrl(`story-${language}.webp`)} alt={text.pullRequest.storyAlt} width={1600} height={508} loading="lazy" decoding="async" className="h-auto w-full" />
              </div>
              <div className="split-text">
                <h3 className="part-title">{text.pullRequest.storyTitle}</h3>
                <div>
                  <p className="body-text">{text.pullRequest.storyDescription}</p>
                  <div className="mt-3"><MoreLink href={demo.story}>{text.pullRequest.storyLink}</MoreLink></div>
                </div>
              </div>
            </div>
            <div>
              <CommentExample language={language} text={text.pullRequest.comment} />
              <div className="split-text">
                <h3 className="part-title">{text.pullRequest.commentTitle}</h3>
                <div>
                  <p className="body-text">{text.pullRequest.commentDescription}</p>
                  <div className="mt-3"><MoreLink href={COMMENT_EXAMPLE_URL}>{text.pullRequest.commentLink}</MoreLink></div>
                </div>
              </div>
            </div>
          </div>
        </FeatureSection>

        <section aria-labelledby="more-title" className="mt-24 border-t border-border pt-12 sm:mt-36 sm:pt-16">
          <h2 id="more-title" className="part-title">{text.more.label}</h2>
          <div className="mt-8 grid gap-x-10 gap-y-12 lg:grid-cols-3 lg:gap-y-0">
            <div className="small-feature">
              <h3>{capture.title}</h3>
              <p>{capture.description}</p>
              <Terminal lines={[capture]} />
            </div>
            <div className="small-feature">
              <h3>{conditions.title}</h3>
              <p>{conditions.description}</p>
              <dl className="terminal font-sans">
                {conditions.rows.map(([term, detail]) => (
                  <div key={term} className="flex gap-3 not-first:mt-3">
                    <dt className="w-16 shrink-0 text-muted-foreground">{term}</dt>
                    <dd>{detail}</dd>
                  </div>
                ))}
              </dl>
            </div>
            <div className="small-feature">
              <h3>{agent.title}</h3>
              <p>{agent.description}</p>
              <Terminal lines={[agent]} />
            </div>
          </div>
        </section>

        <UseCaseSection text={text.useCase} theme={theme} sampleHref={demo.chulgang} />

        <FeatureSection id="start" label={text.start.label} title={text.start.title} description={text.start.description}>
          <div className="terminal relative p-5 pr-14 text-sm sm:p-7 sm:pr-24" role="group" aria-label={text.start.commandsLabel}>
            {INSTALL_COMMANDS.map((command) => <code key={command} className="terminal-command not-first:mt-2.5">{command}</code>)}
            <CopyButton value={INSTALL_COMMANDS.join('\n')} labels={text.start} className="absolute top-3 right-3 bg-card sm:top-5 sm:right-5" />
          </div>
          <p className="mt-4 text-sm text-muted-foreground">{text.start.note}</p>
          <div className="mt-6 flex flex-wrap gap-x-8 gap-y-3">
            <MoreLink href={text.start.readmeHref}>{text.start.readme}</MoreLink>
            <MoreLink href={`${ROOT_FROM[language]}llms.txt`}>{text.start.llms}</MoreLink>
          </div>
        </FeatureSection>
      </main>
      <footer className="mt-24 border-t border-border sm:mt-36">
        <div className="page-width flex flex-wrap justify-between gap-3 py-8 text-sm text-muted-foreground">
          <p>featuremap · {text.footer.license}</p>
          <a href={REPOSITORY_URL} className="hover:text-foreground">GitHub</a>
        </div>
      </footer>
    </>
  )
}

export function HomePage({ language }: { language: Language }) {
  const { theme, chooseTheme } = useHomeTheme()
  return (
    <LocaleProvider locale={language}>
      <ThemeProvider theme={theme} onThemeChange={chooseTheme}>
        <HomeSections language={language} theme={theme} />
      </ThemeProvider>
    </LocaleProvider>
  )
}
