import { cp, mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { featuremap, repoRoot } from './featuremap.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const KOREAN = /[가-힣]/
const JSON_FILES = [
  'featuremap.config.json',
  'flows/01-start.json',
  'versions/1.0.0.json',
  'versions/1.1.0.json',
  'versions/1.2.0.json',
]

function translate(value, dictionary) {
  if (typeof value === 'string') {
    if (!KOREAN.test(value)) return value
    if (!(value in dictionary)) throw new Error(`en.json has no translation for: ${value}`)
    return dictionary[value]
  }
  if (Array.isArray(value)) return value.map((item) => translate(item, dictionary))
  if (typeof value !== 'object' || value === null) return value
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, translate(item, dictionary)]))
}

async function showNewScreensInReleasedVersion(directory) {
  const shots = path.join(directory, 'shots')
  const recaptured = (await readdir(shots)).filter((file) => file.endsWith('-web-2.webp'))
  await Promise.all(recaptured.map((file) => cp(path.join(shots, file), path.join(shots, file.replace('-2.webp', '.webp')))))
}

export async function makeEnglishMap(directory) {
  await rm(directory, { recursive: true, force: true })
  await mkdir(path.dirname(directory), { recursive: true })
  await cp(path.join(repoRoot, 'examples/photosorter'), directory, { recursive: true })
  await rm(path.join(directory, 'replays'), { recursive: true })

  const dictionary = JSON.parse(await readFile(path.join(here, 'en.json'), 'utf8'))
  for (const file of JSON_FILES) {
    const target = path.join(directory, file)
    const translated = translate(JSON.parse(await readFile(target, 'utf8')), dictionary)
    if (translated.meta) translated.meta.lang = 'en'
    for (const flow of translated.flows ?? (translated.cards ? [translated] : [])) {
      for (const card of flow.cards) card.views.web.path = '/'
    }
    await writeFile(target, JSON.stringify(translated, null, 2))
  }
  await rename(path.join(directory, 'featuremap.capture.mjs'), path.join(directory, 'korean.capture.mjs'))
  await cp(path.join(here, 'english.capture.mjs'), path.join(directory, 'featuremap.capture.mjs'))

  await Promise.all([featuremap(['capture', directory]), featuremap(['record', directory])])
  await showNewScreensInReleasedVersion(directory)
}
