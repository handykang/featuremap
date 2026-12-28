import path from 'node:path'
import {
  CONFIG_FILE_NAME,
  FLOWS_DIR_NAME,
  REPLAYS_DIR_NAME,
  STORIES_DIR_NAME,
  VERSIONS_DIR_NAME,
  type FeatureMapDocument,
  type ResolvedTarget,
} from '@featuremap/schema'
import { collectAssetReferences } from '../bundle.js'
import { CAPTURE_CONFIG_FILE } from '../capture/config.js'
import { DEFAULT_SHOTS_DIR } from '../capture/store.js'
import { findBranchPoint, listChangedFiles, listTrackedFiles, openRepository } from './repository.js'

export interface AffectedCard {
  id: string
  title: string
  files: string[]
}

export interface AffectedCards {
  cards: AffectedCard[]
  unlinkedFiles: string[]
  cardsWithoutCodeRefs: string[]
  staleCodeRefs: Array<{ card: string; codeRef: string }>
}

export interface AffectedReport extends AffectedCards {
  since: string
  sha: string
}

interface CodeState {
  folder: string
  changedFiles: readonly string[]
  allFiles: readonly string[]
}

const LOCATION_IN_FILE = /(?:#.*|:[^/]*)$/

function foldersDownTo(folder: string): string[] {
  const parts = folder.split('/').filter(Boolean)
  return ['', ...parts.map((_, index) => parts.slice(0, index + 1).join('/'))]
}

function toPattern(codeRef: string): RegExp {
  const source = codeRef
    .split(/(\*\*\/|\*\*|\*)/)
    .map((part) => {
      if (part === '**/') return '(?:.*/)?'
      if (part === '**') return '.*'
      return part === '*' ? '[^/]*' : part.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')
    })
    .join('')
  return new RegExp(`^${source}(?:/|$)`)
}

export function filesOfCodeRef(codeRef: string, folder: string, files: readonly string[]): string[] {
  const cleaned = path.posix.normalize(codeRef.trim().replace(LOCATION_IN_FILE, '')).replace(/^\/+|\/+$/g, '')
  if (cleaned === '' || cleaned === '.') return []
  const patterns = foldersDownTo(folder).map((parent) => toPattern(path.posix.join(parent, cleaned)))
  return files.filter((file) => patterns.some((pattern) => pattern.test(file)))
}

export function findAffectedCards(document: FeatureMapDocument, { folder, changedFiles, allFiles }: CodeState): AffectedCards {
  const linked = document.flows
    .flatMap(({ cards }) => cards)
    .map(({ id, title, agent }) => {
      const codeRefs = agent?.codeRefs ?? []
      return { id, title, codeRefs, files: [...new Set(codeRefs.flatMap((ref) => filesOfCodeRef(ref, folder, changedFiles)))] }
    })
  const linkedFiles = new Set(linked.flatMap(({ files }) => files))
  return {
    cards: linked.filter(({ files }) => files.length > 0).map(({ id, title, files }) => ({ id, title, files })),
    unlinkedFiles: changedFiles.filter((file) => !linkedFiles.has(file)),
    cardsWithoutCodeRefs: linked.filter(({ codeRefs }) => codeRefs.length === 0).map(({ id }) => id),
    staleCodeRefs: linked.flatMap(({ id, codeRefs }) =>
      codeRefs.filter((ref) => filesOfCodeRef(ref, folder, allFiles).length === 0).map((codeRef) => ({ card: id, codeRef })),
    ),
  }
}

function recognizeMapFiles(document: FeatureMapDocument, { kind, entry }: ResolvedTarget, folder: string): (file: string) => boolean {
  const inMap = (name: string) => path.posix.join(folder, name)
  const files = new Set([path.basename(entry), CONFIG_FILE_NAME, CAPTURE_CONFIG_FILE, ...collectAssetReferences(document)].map(inMap))
  const extensionsByFolder = new Map<string, readonly string[]>([
    [inMap(VERSIONS_DIR_NAME), ['.json']],
    [inMap(REPLAYS_DIR_NAME), ['.json', '.webm']],
    [inMap(DEFAULT_SHOTS_DIR), ['.png', '.webp']],
    ...(kind === 'directory' ? [FLOWS_DIR_NAME, STORIES_DIR_NAME].map((name) => [inMap(name), ['.json']] as const) : []),
  ])
  return (file) =>
    files.has(file) || extensionsByFolder.get(path.posix.dirname(file))?.includes(path.posix.extname(file)) === true
}

export async function reportAffectedCards(
  document: FeatureMapDocument,
  resolved: ResolvedTarget,
  since: string | undefined,
  command: string,
): Promise<AffectedReport> {
  const repository = await openRepository(resolved.root, command)
  const { name, sha } = await findBranchPoint(repository, since, command)
  const [changed, trackedFiles] = await Promise.all([listChangedFiles(repository, sha), listTrackedFiles(repository)])
  const isMapFile = recognizeMapFiles(document, resolved, repository.folder)
  const changedFiles = changed.filter((file) => !isMapFile(file))
  const code = { folder: repository.folder, changedFiles, allFiles: [...trackedFiles, ...changedFiles] }
  return { since: name, sha, ...findAffectedCards(document, code) }
}

export function describeBlindSpots({ unlinkedFiles, cardsWithoutCodeRefs, staleCodeRefs }: AffectedCards): string {
  const section = (heading: string, items: readonly string[]) =>
    items.length > 0 ? `! ${heading}\n${items.map((item) => `    ${item}\n`).join('')}` : ''
  return [
    section('may be missed, because these cards have no agent.codeRefs:', cardsWithoutCodeRefs),
    section('may be missed, because these codeRefs match no file:', staleCodeRefs.map(({ card, codeRef }) => `${card}: ${codeRef}`)),
    section('changed, but no card names these files (for shared code, choose the cards with capture --card):', unlinkedFiles),
  ].join('')
}
