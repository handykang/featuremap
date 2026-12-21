import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.dirname(fileURLToPath(import.meta.url))
const srcCss = path.resolve(root, '../src/styles.css')
const distDir = path.resolve(root, '../dist')
const distCss = path.join(distDir, 'styles.css')

await mkdir(distDir, { recursive: true })
await copyFile(srcCss, distCss)
const content = await readFile(distCss, 'utf8')
await writeFile(distCss, `${content.trimEnd()}\n\n@source "./index.js";\n`, 'utf8')
