import path from 'node:path'
import type { FeatureMapDocument, Meta } from '@featuremap/schema'
import { accentCss, type Accent } from './accent.js'
import type { ReaderTheme } from './bundle.js'
import { IMAGE_TYPES } from './media-types.js'
import { logoName, type ReaderOptions } from './reader-options.js'

interface PageIcon {
  type: string | undefined
  href: string
}

interface ReaderPage {
  theme: ReaderTheme
  accent?: Accent
  icon?: PageIcon
  description?: string
}

export interface IndexHtmlOptions {
  title?: string
  base?: string | null
  lang?: Meta['lang']
  reader?: ReaderPage
}

const FOLLOW_DEVICE =
  "<script>if (matchMedia('(prefers-color-scheme: dark)').matches) document.documentElement.classList.add('dark')</script>"
const TOP_BAR_COLOR = { light: '#ffffff', dark: '#12141b' }
// See: docs/constraints/view-transition-opt-in.md
const PAGE_TRANSITION = [
  '<style id="page-transition">@view-transition { navigation: auto; } @media (prefers-reduced-motion: reduce) { @view-transition { navigation: none; } }</style>',
  `<script>
      {
        const { sheet } = document.getElementById('page-transition')
        const rule = sheet.cssRules[0]?.cssText
        let isOptedIn = rule !== undefined
        addEventListener('pagereveal', ({ viewTransition }) => {
          if (viewTransition || !isOptedIn) return
          sheet.deleteRule(0)
          isOptedIn = false
        })
        addEventListener('pagehide', () => {
          if (isOptedIn || !rule) return
          sheet.insertRule(rule, 0)
          isOptedIn = true
        })
      }
    </script>`,
]
const FLOWS_IN_DESCRIPTION = 5
const DESCRIPTION: Record<Meta['lang'], (name: string, flows: string) => string> = {
  ko: (name, flows) => `${name}에 어떤 화면이 있고 어떤 순서로 쓰는지 보여 주는 지도: ${flows}`,
  en: (name, flows) => `A map of the screens in ${name} and how they connect: ${flows}`,
  ja: (name, flows) => `${name}の画面と、その使い方の流れがわかるマップ: ${flows}`,
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

function describeMap({ meta, flows }: FeatureMapDocument): string {
  const titles = flows.slice(0, FLOWS_IN_DESCRIPTION).map(({ title }) => title)
  return DESCRIPTION[meta.lang](meta.name, titles.join(', '))
}

export function toReaderPage({ theme, accent, logoFile }: ReaderOptions, logoBase: string, document?: FeatureMapDocument): ReaderPage {
  return {
    theme,
    accent,
    ...(logoFile !== undefined ? { icon: { type: IMAGE_TYPES[path.extname(logoFile).toLowerCase()], href: `${logoBase}${logoName(logoFile)}` } } : {}),
    ...(document ? { description: describeMap(document) } : {}),
  }
}

function themeColors(theme: ReaderTheme): string[] {
  if (theme !== 'system') return [`<meta name="theme-color" content="${TOP_BAR_COLOR[theme]}" />`]
  return (['light', 'dark'] as const).map(
    (scheme) => `<meta name="theme-color" media="(prefers-color-scheme: ${scheme})" content="${TOP_BAR_COLOR[scheme]}" />`,
  )
}

function readerHead({ theme, accent, icon, description }: ReaderPage): string[] {
  return [
    ...(description ? [`<meta name="description" content="${escapeHtml(description)}" />`] : []),
    ...themeColors(theme),
    ...(icon ? [`<link rel="icon" type="${icon.type}" href="${escapeHtml(icon.href)}" />`] : []),
    ...(accent ? [`<style>\n      ${accentCss(accent)}\n    </style>`] : []),
    ...PAGE_TRANSITION,
  ]
}

const indent = (lines: readonly string[]) => lines.map((line) => `\n    ${line}`).join('')

export function renderIndexHtml(template: string, { title, base, lang, reader }: IndexHtmlOptions): string {
  const first = [...(base ? [`<base href="${escapeHtml(base)}" />`] : []), ...(reader?.theme === 'system' ? [FOLLOW_DEVICE] : [])]
  const html = `<html lang="${lang ?? 'en'}"${reader?.theme === 'dark' ? ' class="dark"' : ''}>`
  return template
    .replace('<html lang="en">', html)
    .replace('<head>', () => `<head>${indent(first)}`)
    .replace(/\s*<\/head>/, (end) => (reader ? `${indent(readerHead(reader))}\n  </head>` : end))
    .replace(/<title>[\s\S]*?<\/title>/, (current) => (title === undefined ? current : `<title>${escapeHtml(title)}</title>`))
}
