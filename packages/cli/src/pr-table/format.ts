import { escapeMarkdown, formatMarkdownImage, type Column, type Meta } from '@featuremap/schema'

export interface TableScreen {
  title: string
  column: Column
  before: string | null
  after: string | null
}

type Side = 'before' | 'after'

const SIDES: readonly Side[] = ['before', 'after']
const IMAGE_WIDTH_BY_FRAME = { desktop: 360, tablet: 300, mobile: 220, phone: 220 } as const
const TEXT = {
  ko: { screen: '화면', before: '전', after: '후', added: '새 화면', removed: '지운 화면', changed: '변경' },
  en: { screen: 'Screen', before: 'Before', after: 'After', added: 'New screen', removed: 'Removed', changed: 'Changed' },
  ja: { screen: '画面', before: '変更前', after: '変更後', added: '新しい画面', removed: '削除した画面', changed: '変更' },
} as const satisfies Record<Meta['lang'], unknown>

function describeScreen({ title, column, before, after }: TableScreen, { lang, columns }: Meta) {
  const status = before === null ? 'added' : after === null ? 'removed' : 'changed'
  return { title, status: TEXT[lang][status], columnLabel: columns.length > 1 ? column.label : null }
}

export function formatPrTable(screens: readonly TableScreen[], meta: Meta): string {
  return screens
    .map((screen) => {
      const { title, status, columnLabel } = describeScreen(screen, meta)
      const heading = [`**${escapeMarkdown(title)}**`, ...(columnLabel ? [escapeMarkdown(columnLabel)] : []), status].join(' · ')
      const tables = SIDES.flatMap((side) => {
        const src = screen[side]
        if (src === null) return []
        const label = TEXT[meta.lang][side]
        const image = formatMarkdownImage({ src, width: IMAGE_WIDTH_BY_FRAME[screen.column.frame ?? meta.frame], alt: `${title} ${label}` })
        return [`<table align="left"><tr><th align="left">${label}</th></tr><tr><td>${image}</td></tr></table>`]
      })
      return `${heading}\n\n${tables.join('\n')}\n<br clear="all">\n`
    })
    .join('\n')
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

export function formatSheetHtml(screens: readonly TableScreen[], meta: Meta): string {
  const text = TEXT[meta.lang]
  const rows = screens.map((screen) => {
    const { title, status, columnLabel } = describeScreen(screen, meta)
    const width = IMAGE_WIDTH_BY_FRAME[screen.column.frame ?? meta.frame]
    const cells = SIDES.map((side) => {
      const src = screen[side]
      return `<td>${src === null ? `<span>${status}</span>` : `<img src="${escapeHtml(src)}" width="${width}">`}</td>`
    })
    const details = [...(columnLabel ? [columnLabel] : []), status].map(escapeHtml).join('<br>')
    return `<tr><th scope="row">${escapeHtml(title)}<small>${details}</small></th>${cells.join('')}</tr>`
  })
  return `<!doctype html><html lang="${meta.lang}"><meta charset="utf-8"><style>
body{margin:0;padding:16px;width:max-content;background:#fff;color:#1f2328;font:14px/1.5 system-ui,sans-serif}
table{border-collapse:collapse}th,td{border:1px solid #d1d9e0;padding:10px;text-align:left;vertical-align:top}
thead{background:#f6f8fa}tbody th{width:150px;overflow-wrap:anywhere}small{display:block;font-weight:400;color:#59636e}
img{display:block;height:auto;border:1px solid #d1d9e0}span{color:#59636e}
</style><table><thead><tr><th>${text.screen}</th><th>${text.before}</th><th>${text.after}</th></tr></thead><tbody>${rows.join('')}</tbody></table></html>`
}
