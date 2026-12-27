import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { loadFeatureMap, resolveTarget } from '@featuremap/schema'
import { loadCaptureConfig } from '../capture/config.js'
import { fileNamePart } from '../capture/store.js'
import { findBranchPoint, openRepository } from '../git/repository.js'
import { requirePath, UsageError, type CliIo } from '../io.js'
import { openTableBrowser, type OpenTableBrowser } from '../pr-table/browser.js'
import { formatPrTable, formatSheetHtml, type TableScreen } from '../pr-table/format.js'
import { findChangedScreens, type ChangedScreen } from '../pr-table/screens.js'

const FILE_PLACEHOLDER = '{file}'
const TABLE_FILE = 'table.md'
const SHEET_FILE = 'table.png'
const EARLIER_OUTPUT = /^(?:table\.(?:md|png)|\d{2,}-.+-(?:before|after)\.png)$/
const here = path.dirname(fileURLToPath(import.meta.url))

function parseImageUrl(template: string | undefined): (file: string) => string {
  if (template === undefined) return encodeURIComponent
  const urlOf = (file: string) => template.replaceAll(FILE_PLACEHOLDER, encodeURIComponent(file))
  const isUsable = template.includes(FILE_PLACEHOLDER) && URL.canParse(urlOf('a')) && /^https?:$/.test(new URL(urlOf('a')).protocol)
  if (!isUsable) throw new UsageError(`featuremap pr-table: --image-url must be an http(s) URL that contains ${FILE_PLACEHOLDER}`)
  return urlOf
}

async function prepareFolder(folder: string): Promise<void> {
  await mkdir(folder, { recursive: true })
  const names = await readdir(folder)
  if (names.length > 0 && !names.includes(TABLE_FILE)) {
    throw new UsageError(`featuremap pr-table: --out "${folder}" is not empty and has no earlier ${TABLE_FILE}`)
  }
  await Promise.all(names.filter((name) => EARLIER_OUTPUT.test(name)).map((name) => rm(path.join(folder, name))))
}

export async function prTableCommand(
  args: string[],
  io: CliIo,
  openBrowser: OpenTableBrowser = openTableBrowser,
): Promise<number> {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      since: { type: 'string' },
      'image-url': { type: 'string' },
      out: { type: 'string', short: 'o' },
      config: { type: 'string' },
    },
  })
  const target = path.resolve(io.cwd, requirePath(positionals, 'pr-table'))
  const urlOf = parseImageUrl(values['image-url'])
  const document = await loadFeatureMap(target)
  const resolved = await resolveTarget(target)
  const config = await loadCaptureConfig(resolved.root, values.config && path.resolve(io.cwd, values.config), 'pr-table')
  const repository = await openRepository(resolved.root, 'pr-table')
  const { name, sha } = await findBranchPoint(repository, values.since, 'pr-table')
  const changed = await findChangedScreens(document, resolved, repository, sha)
  const out = values.out ? path.resolve(io.cwd, values.out) : await mkdtemp(path.join(os.tmpdir(), 'featuremap-pr-table-'))
  await prepareFolder(out)
  if (changed.length === 0) {
    io.stderr(`no screenshot changed since ${name} (${sha.slice(0, 7)})\n`)
    return 0
  }

  const browser = await openBrowser({ searchFrom: [resolved.root, io.cwd, here], launchOptions: config.launchOptions })
  try {
    const inMarkdown: TableScreen[] = []
    const inSheet: TableScreen[] = []
    for (const [index, { cardId, title, column, ...images }] of changed.entries()) {
      const baseName = `${String(index + 1).padStart(2, '0')}-${fileNamePart(cardId)}-${fileNamePart(column.key)}`
      const save = async (side: keyof Pick<ChangedScreen, 'before' | 'after'>) => {
        const image = images[side]
        if (!image) return { markdown: null, sheet: null }
        const file = `${baseName}-${side}.png`
        const png = await browser.toPng(image)
        await writeFile(path.join(out, file), png)
        return { markdown: urlOf(file), sheet: `data:image/png;base64,${png.toString('base64')}` }
      }
      const [before, after] = [await save('before'), await save('after')]
      inMarkdown.push({ title, column, before: before.markdown, after: after.markdown })
      inSheet.push({ title, column, before: before.sheet, after: after.sheet })
    }
    const table = formatPrTable(inMarkdown, document.meta)
    await writeFile(path.join(out, TABLE_FILE), table)
    await writeFile(path.join(out, SHEET_FILE), await browser.drawSheet(formatSheetHtml(inSheet, document.meta)))
    io.stdout(table)
  } finally {
    await browser.close()
  }
  io.stderr(`${changed.length} changed since ${name} (${sha.slice(0, 7)}), saved to ${out}\n`)
  if (values['image-url'] === undefined) {
    io.stderr(`the table has file names only: upload the images, then pass --image-url 'https://…/${FILE_PLACEHOLDER}'\n`)
  }
  return 0
}
