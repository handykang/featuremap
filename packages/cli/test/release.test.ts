import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { run } from '../src/cli.js'

const repository = fileURLToPath(new URL('../../../', import.meta.url))
const read = (file: string) => readFile(path.join(repository, file), 'utf8')
const readVersion = async (file: string) => (JSON.parse(await read(file)) as { version: string }).version

const toolVersion = await readVersion('package.json')
const packageFiles = (
  await Promise.all(['packages', 'apps'].map(async (folder) => (await readdir(path.join(repository, folder))).map((name) => `${folder}/${name}/package.json`)))
).flat()

async function cli(...argv: string[]) {
  let stdout = ''
  let stderr = ''
  const code = await run(argv, {
    stdout: (text) => (stdout += text),
    stderr: (text) => (stderr += text),
    now: () => new Date(),
    cwd: repository,
  })
  return { code, stdout, stderr }
}

describe('the version in the root package.json', () => {
  it.each(packageFiles)('is the version of %s', async (file) => {
    expect(await readVersion(file)).toBe(toolVersion)
  })

  it.each(['CHANGELOG.md', 'CHANGELOG.ko.md'])('is the newest released entry of %s', async (file) => {
    expect(/^## (\d\S*)/m.exec(await read(file))?.[1]).toBe(toolVersion)
  })

  it.each(['README.md', 'README.ko.md', 'llms.txt'])('is the tag that %s tells people to use', async (file) => {
    const tags = (await read(file)).match(/\bv\d+\.\d+\.\d+\b/g)
    expect(new Set(tags)).toEqual(new Set([`v${toolVersion}`]))
  })
})

describe('featuremap --version', () => {
  it.each(['--version', '-v'])('%s prints the version of the tool', async (flag) => {
    expect(await cli(flag)).toEqual({ code: 0, stdout: `${toolVersion}\n`, stderr: '' })
  })

  it.each(['snapshot', 'migrate'])('leaves --version after %s to that command', async (command) => {
    const { code, stdout, stderr } = await cli(command, '--version', '9.9.9')
    expect({ code, stdout }).toEqual({ code: 1, stdout: '' })
    expect(stderr).toBe(`featuremap ${command}: missing <path>\n`)
  })
})
