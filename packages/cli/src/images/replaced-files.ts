import { createHash } from 'node:crypto'
import { lstat, readFile, realpath, rm } from 'node:fs/promises'
import path from 'node:path'
import type { FeatureMapDocument, ResolvedTarget } from '@featuremap/schema'
import { resolveAssetPath } from '../bundle.js'
import { folderOf, writeToCache } from '../capture/originals.js'
import { countUses } from '../capture/store.js'
import { findMentions, listLinks, locateInRepository, type Repository } from '../git/repository.js'

const RECORD_FILE = 'replaced-by-webp.json'

export interface ReplacedFile {
  image: string
  sha256: string
}

export interface DeletedFiles {
  deleted: string[]
  kept: Array<{ image: string; reason: string }>
}

const hashOf = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')

export async function describeReplaced(root: string, image: string): Promise<ReplacedFile> {
  return { image, sha256: hashOf(await readFile(resolveAssetPath(root, image)!)) }
}

export async function readReplaced(map: ResolvedTarget): Promise<ReplacedFile[]> {
  const text = await readFile(path.join(folderOf(map), RECORD_FILE), 'utf8').catch(() => '[]')
  return JSON.parse(text) as ReplacedFile[]
}

export async function writeReplaced(map: ResolvedTarget, files: readonly ReplacedFile[]): Promise<void> {
  const byImage = new Map(files.map((file) => [file.image, file]))
  await writeToCache(map, RECORD_FILE, `${JSON.stringify([...byImage.values()], null, 2)}\n`)
}

function spellingsOf(image: string): string[] {
  const name = path.posix.basename(image)
  const composed = [name.normalize('NFC'), name.normalize('NFD')]
  return [...new Set([...composed, ...composed.map(encodeURI), ...composed.map(encodeURIComponent)])]
}

export async function deleteUnused(
  { root }: ResolvedTarget,
  document: FeatureMapDocument,
  repository: Repository,
  candidates: readonly ReplacedFile[],
): Promise<DeletedFiles> {
  const [mentions, links] = await Promise.all([
    findMentions(repository, candidates.flatMap(({ image }) => spellingsOf(image))),
    listLinks(repository).then((files) => Promise.all(files.map((file) => realpath(file).catch(() => file)))),
  ])

  const reasonToKeep = async ({ image, sha256 }: ReplacedFile, file: string): Promise<string | null> => {
    if (countUses(root, document, file) > 0) return 'the map uses it'
    if (hashOf(await readFile(file)) !== sha256) return 'it changed after it was converted'
    if ((await locateInRepository(repository, path.dirname(file))) === null) return 'it is outside the repository'
    if (links.includes(await realpath(file))) return 'a link points to it'
    const words = spellingsOf(image).map((word) => word.toLowerCase())
    const mention = mentions.find(({ word }) => words.includes(word.toLowerCase()))
    return mention ? `${mention.file} mentions ${path.posix.basename(image)}` : null
  }

  const result: DeletedFiles = { deleted: [], kept: [] }
  for (const candidate of candidates) {
    const { image } = candidate
    const file = resolveAssetPath(root, image)
    const isFile = file !== null && (await lstat(file).then((info) => info.isFile(), () => false))
    if (!file || !isFile) continue
    const reason = await reasonToKeep(candidate, file)
    if (reason === null) {
      await rm(file)
      result.deleted.push(image)
    } else result.kept.push({ image, reason })
  }
  return result
}
