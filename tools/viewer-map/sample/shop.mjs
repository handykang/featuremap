import { execFileSync } from 'node:child_process'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

const here = import.meta.dirname
const CHANGED_AFTER_THE_RUNS = 'src/pages/payment.tsx'
const RUN_WITHOUT_COMMIT = '2025-12-20-keep-shopping'
const GIT_SETTINGS = ['-c', 'user.name=Mori', '-c', 'user.email=mori@example.com', '-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false']

export const SAMPLE_MAP = path.join(here, 'featuremap.json')

export async function makeSampleShop(folder) {
  const git = (...args) => execFileSync('git', [...GIT_SETTINGS, ...args], { cwd: folder, encoding: 'utf8', stdio: 'pipe' })
  const write = async (file, content) => {
    await mkdir(path.dirname(path.join(folder, file)), { recursive: true })
    await writeFile(path.join(folder, file), content)
  }
  const save = () => {
    git('add', '--all')
    git('commit', '--quiet', '--message', 'save')
  }

  const { flows } = JSON.parse(await readFile(SAMPLE_MAP, 'utf8'))
  const codeFiles = new Set(flows.flatMap(({ cards }) => cards.flatMap(({ agent }) => agent?.codeRefs ?? [])))
  await mkdir(folder, { recursive: true })
  git('init', '--quiet')
  for (const file of codeFiles) await write(file, `export const page = '${file}'\n`)
  save()
  const commit = git('rev-parse', 'HEAD').trim()
  await write(CHANGED_AFTER_THE_RUNS, 'export const page = "changed"\n')
  save()

  const { $schema: _schema, ...checks } = JSON.parse(await readFile(path.join(here, 'checks.json'), 'utf8'))
  const runs = checks.runs.map((run) => (run.id === RUN_WITHOUT_COMMIT ? run : { ...run, commit }))
  await write('checks.json', JSON.stringify({ ...checks, runs }, null, 2))
  return { map: SAMPLE_MAP, options: ['--checks', path.join(folder, 'checks.json'), '--repo', folder] }
}
