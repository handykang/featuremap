import { cp, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

const here = import.meta.dirname

export async function writeTranslatedMap(folder) {
  await cp(path.join(here, 'shots'), path.join(folder, 'shots'), { recursive: true })
  const [map, locales] = await Promise.all(['featuremap.json', 'locales.json'].map(async (name) => JSON.parse(await readFile(path.join(here, name), 'utf8'))))
  const file = path.join(folder, 'featuremap.json')
  await writeFile(file, JSON.stringify({ ...map, locales }, null, 2))
  return file
}
