import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import {
  CONFIG_FILE_NAME,
  FLOWS_DIR_NAME,
  VERSIONS_DIR_NAME,
  loadFeatureMap,
  type FeatureMapDocument,
} from '@featuremap/schema'
import type { Github, TreeEntry } from './github.js'

export interface MapAtCommit {
  sha: string
  folder: string
  document: FeatureMapDocument
  blobShaByPath: ReadonlyMap<string, string>
}

const REGULAR_FILE_MODES = ['100644', '100755']
const MAX_JSON_FILES = 1_000
const MAX_JSON_BYTES = 5 * 1024 * 1024

export function normalizeMapPath(input: string): string {
  const segments = input.split('/').filter((segment) => segment !== '' && segment !== '.')
  if (segments.includes('..')) throw new Error('path must stay inside the repository')
  return segments.join('/')
}

async function findEntry(github: Github, commitSha: string, mapPath: string): Promise<{ parent: string; entry: TreeEntry } | null> {
  const segments = mapPath.split('/')
  let parent = commitSha
  for (const [index, segment] of segments.entries()) {
    const entry = (await github.tree(parent, { recursive: false })).find((candidate) => candidate.path === segment)
    if (!entry) return null
    if (index === segments.length - 1) return { parent, entry }
    if (entry.type !== 'tree') return null
    parent = entry.sha
  }
  return null
}

function isMapJson(file: string, entryFile: string, jsonFolders: readonly string[]): boolean {
  if (file.includes('\\')) return false
  if (file === entryFile) return true
  const [folder = '', name, ...rest] = file.split('/')
  return rest.length === 0 && jsonFolders.includes(folder) && name?.endsWith('.json') === true
}

async function loadFromBlobs(github: Github, files: TreeEntry[], target: string): Promise<FeatureMapDocument> {
  if (files.length > MAX_JSON_FILES) throw new Error(`the map has more than ${MAX_JSON_FILES} JSON files`)
  const root = await mkdtemp(path.join(os.tmpdir(), 'featuremap-pr-'))
  try {
    for (const { path: file, sha, size = 0 } of files) {
      if (size > MAX_JSON_BYTES) throw new Error('a map JSON file is larger than 5 MB')
      const destination = path.join(root, file)
      await mkdir(path.dirname(destination), { recursive: true })
      await writeFile(destination, await github.blob(sha))
    }
    return await loadFeatureMap(path.join(root, target))
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}

export async function readMapAtCommit(github: Github, sha: string, mapPath: string): Promise<MapAtCommit | null> {
  const found = await findEntry(github, sha, mapPath)
  if (!found) return null
  const isFolder = found.entry.type === 'tree'
  const folder = isFolder ? mapPath : mapPath.split('/').slice(0, -1).join('/')
  const entryFile = isFolder ? CONFIG_FILE_NAME : found.entry.path
  const entries = (await github.tree(isFolder ? found.entry.sha : found.parent, { recursive: true })).filter(
    ({ type, mode }) => type === 'blob' && REGULAR_FILE_MODES.includes(mode),
  )
  if (!entries.some((entry) => entry.path === entryFile)) return null
  const jsonFolders = isFolder ? [FLOWS_DIR_NAME, VERSIONS_DIR_NAME] : [VERSIONS_DIR_NAME]
  const jsonFiles = entries.filter((entry) => isMapJson(entry.path, entryFile, jsonFolders))
  return {
    sha,
    folder,
    document: await loadFromBlobs(github, jsonFiles, isFolder ? '.' : entryFile),
    blobShaByPath: new Map(entries.map((entry) => [entry.path, entry.sha])),
  }
}
