import type { Meta } from '@featuremap/schema'
import type { ReaderTheme } from './bundle.js'

export interface IndexHtmlOptions {
  title?: string
  base?: string | null
  lang?: Meta['lang']
  theme?: ReaderTheme
}

const FOLLOW_DEVICE =
  "<script>if (matchMedia('(prefers-color-scheme: dark)').matches) document.documentElement.classList.add('dark')</script>"

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

export function renderIndexHtml(template: string, { title, base, lang, theme }: IndexHtmlOptions): string {
  const head = [
    ...(base ? [`<base href="${escapeHtml(base)}" />`] : []),
    ...(theme === 'system' ? [FOLLOW_DEVICE] : []),
  ].map((line) => `\n    ${line}`)
  const html = `<html lang="${lang ?? 'en'}"${theme === 'dark' ? ' class="dark"' : ''}>`
  return template
    .replace('<html lang="en">', html)
    .replace('<head>', () => `<head>${head.join('')}`)
    .replace(/<title>[\s\S]*?<\/title>/, (current) => (title === undefined ? current : `<title>${escapeHtml(title)}</title>`))
}
