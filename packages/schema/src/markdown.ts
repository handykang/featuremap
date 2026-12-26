const INVISIBLE_BREAK = '\u200B'

function breakGithubReferences(text: string): string {
  return text
    .replace(/[@#]/g, `$&${INVISIBLE_BREAK}`)
    .replace(/:\/\//g, `:${INVISIBLE_BREAK}//`)
    .replace(/\bwww\./gi, `www${INVISIBLE_BREAK}.`)
    .replace(/\/(?=\d)/g, `/${INVISIBLE_BREAK}`)
    .replace(/-(?=\d)/g, `-${INVISIBLE_BREAK}`)
    .replace(/\bGHSA-/gi, `$&${INVISIBLE_BREAK}`)
    .replace(/[0-9a-f]{7,}/gi, (hash) => hash.replace(/.{6}(?=.)/g, `$&${INVISIBLE_BREAK}`))
}

export function escapeMarkdown(text: string): string {
  return breakGithubReferences(text.replace(/\s+/g, ' ').trim())
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/[\\`*_[\]|~#]/g, '\\$&')
    .replace(/\$/g, '<span>$</span>')
}

function escapeAttribute(text: string): string {
  return text
    .replace(/\s+/g, ' ')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\|/g, '&#124;')
    .replace(/`/g, '&#96;')
}

export interface MarkdownImage {
  src: string
  width: number
  alt: string
}

export function formatMarkdownImage({ src, width, alt }: MarkdownImage): string {
  return `<img src="${escapeAttribute(src)}" width="${width}" alt="${escapeAttribute(breakGithubReferences(alt))}">`
}

export function formatTableRow(cells: readonly string[]): string {
  return `| ${cells.join(' | ')} |`
}

export function formatTableDivider(columnCount: number): string {
  return `|${' --- |'.repeat(columnCount)}`
}
