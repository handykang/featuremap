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
import { CAPTURE_CONFIG_FILE, type AffectedSettings, type SharedFiles } from '../capture/config.js'
import { assertKnown } from '../capture/plan.js'
import { DEFAULT_SHOTS_DIR } from '../capture/store.js'
import {
  findBranchPoint,
  listChangedFiles,
  listPresentFiles,
  listTrackedFiles,
  locateInRepository,
  openOtherRepository,
  openRepository,
  type Repository,
} from './repository.js'

export const AFFECTED_OPTIONS = {
  since: { type: 'string' },
  repo: { type: 'string' },
  ignore: { type: 'string', multiple: true, default: [] as string[] },
  shared: { type: 'string', multiple: true, default: [] as string[] },
} as const

export interface AffectedValues {
  since?: string
  repo?: string
  ignore: string[]
  shared: string[]
}

export interface AffectedCard {
  id: string
  title: string
  files: string[]
}

export interface StaleCodeRef {
  card: string
  codeRef: string
}

export interface AffectedCards {
  cards: AffectedCard[]
  unlinkedFiles: string[]
  cardsWithoutCodeRefs: string[]
  staleCodeRefs: StaleCodeRef[]
  staleSharedFiles: string[]
}

export interface AffectedReport extends AffectedCards {
  since: string
  sha: string
  hint?: string
}

interface CodeState {
  folders: readonly string[]
  changedFiles: readonly string[]
  allFiles: readonly string[]
  shared: readonly SharedFiles[]
}

const REPO_HINT = 'if the code is in another repository, pass --repo <folder>'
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

export function filesOfCodeRef(codeRef: string, folders: readonly string[], files: readonly string[]): string[] {
  const cleaned = path.posix.normalize(codeRef.trim().replace(LOCATION_IN_FILE, '')).replace(/^\/+|\/+$/g, '')
  if (cleaned === '' || cleaned === '.') return []
  const parents = new Set(folders.flatMap(foldersDownTo))
  const patterns = [...parents].map((parent) => toPattern(path.posix.join(parent, cleaned)))
  return files.filter((file) => patterns.some((pattern) => pattern.test(file)))
}

function listStaleCodeRefs(document: FeatureMapDocument, folders: readonly string[], files: readonly string[]): StaleCodeRef[] {
  return document.flows
    .flatMap(({ cards }) => cards)
    .flatMap(({ id, agent }) => (agent?.codeRefs ?? []).map((codeRef) => ({ card: id, codeRef })))
    .filter(({ codeRef }) => filesOfCodeRef(codeRef, folders, files).length === 0)
}

export function findAffectedCards(
  document: FeatureMapDocument,
  { folders, changedFiles, allFiles, shared }: CodeState,
): AffectedCards {
  const changedBy = (patterns: readonly string[]) => patterns.flatMap((pattern) => filesOfCodeRef(pattern, folders, changedFiles))
  const changedShared = shared.map(({ files, flows }) => ({ flows, files: changedBy(files) }))
  const linked = document.flows.flatMap((flow) => {
    const sharedFiles = changedShared.flatMap(({ files, flows }) => (flows === undefined || flows.includes(flow.id) ? files : []))
    return flow.cards.map(({ id, title, agent }) => {
      const codeRefs = agent?.codeRefs ?? []
      return { id, title, codeRefs, files: [...new Set([...changedBy(codeRefs), ...sharedFiles])] }
    })
  })
  const linkedFiles = new Set([...linked, ...changedShared].flatMap(({ files }) => files))
  return {
    cards: linked.filter(({ files }) => files.length > 0).map(({ id, title, files }) => ({ id, title, files })),
    unlinkedFiles: changedFiles.filter((file) => !linkedFiles.has(file)),
    cardsWithoutCodeRefs: linked.filter(({ codeRefs, files }) => codeRefs.length === 0 && files.length === 0).map(({ id }) => id),
    staleCodeRefs: listStaleCodeRefs(document, folders, allFiles),
    staleSharedFiles: shared.flatMap(({ files }) => files).filter((pattern) => filesOfCodeRef(pattern, folders, allFiles).length === 0),
  }
}

function recognizeMapFiles(document: FeatureMapDocument, { kind, entry }: ResolvedTarget, folder: string): (file: string) => boolean {
  const inMap = (name: string) => path.posix.join(folder, name)
  const files = new Set([path.basename(entry), CONFIG_FILE_NAME, CAPTURE_CONFIG_FILE, ...collectAssetReferences(document)].map(inMap))
  const extensionsByFolder = new Map<string, readonly string[]>([
    [inMap(VERSIONS_DIR_NAME), ['.json']],
    [inMap(REPLAYS_DIR_NAME), ['.json', '.webm']],
    [inMap(DEFAULT_SHOTS_DIR), ['.png', '.webp', '.avif', '.jpg', '.jpeg']],
    ...(kind === 'directory' ? [FLOWS_DIR_NAME, STORIES_DIR_NAME].map((name) => [inMap(name), ['.json']] as const) : []),
  ])
  return (file) =>
    files.has(file) || extensionsByFolder.get(path.posix.dirname(file))?.includes(path.posix.extname(file)) === true
}

async function openCode(repo: string | undefined, root: string, command: string): Promise<Repository> {
  return repo === undefined ? openRepository(root, command, `\n${REPO_HINT}`) : openOtherRepository(repo, command)
}

function foldersOfCodeRefs(repository: Repository, mapFolder: string | null): string[] {
  return mapFolder === null ? [repository.folder] : [repository.folder, mapFolder]
}

export async function reportAffectedCards(
  document: FeatureMapDocument,
  resolved: ResolvedTarget,
  values: AffectedValues,
  { command, cwd, settings = {} }: { command: string; cwd: string; settings: AffectedSettings | undefined },
): Promise<AffectedReport> {
  const shared = [...(settings.shared ?? []), ...(values.shared.length > 0 ? [{ files: values.shared }] : [])]
  const flowIds = document.flows.map(({ id }) => id)
  assertKnown('flow in the capture config', shared.flatMap(({ flows }) => flows ?? []), flowIds, command)

  const repository = await openCode(values.repo && path.resolve(cwd, values.repo), resolved.root, command)
  const { name, sha } = await findBranchPoint(repository, values.since, command)
  const [changed, trackedFiles, mapFolder] = await Promise.all([
    listChangedFiles(repository, sha),
    listTrackedFiles(repository),
    locateInRepository(repository, resolved.root),
  ])
  const folders = foldersOfCodeRefs(repository, mapFolder)
  const isMapFile = mapFolder === null ? () => false : recognizeMapFiles(document, resolved, mapFolder)
  const codeFiles = changed.filter((file) => !isMapFile(file))
  const ignored = new Set([...(settings.ignore ?? []), ...values.ignore].flatMap((pattern) => filesOfCodeRef(pattern, folders, codeFiles)))
  const code = {
    folders,
    changedFiles: codeFiles.filter((file) => !ignored.has(file)),
    allFiles: [...trackedFiles, ...codeFiles],
    shared,
  }
  const affected = findAffectedCards(document, code)
  const codeRefCount = document.flows.flatMap(({ cards }) => cards.flatMap(({ agent }) => agent?.codeRefs ?? [])).length
  const isCodeElsewhere = values.repo === undefined && codeRefCount > 0 && affected.staleCodeRefs.length === codeRefCount
  return {
    since: name,
    sha,
    ...affected,
    ...(isCodeElsewhere ? { hint: `no codeRef matches a file in ${repository.top}: ${REPO_HINT}` } : {}),
  }
}

export async function findStaleCodeRefs(document: FeatureMapDocument, root: string, repo: string, command: string): Promise<StaleCodeRef[]> {
  const repository = await openOtherRepository(repo, command)
  const [files, mapFolder] = await Promise.all([listPresentFiles(repository), locateInRepository(repository, root)])
  return listStaleCodeRefs(document, foldersOfCodeRefs(repository, mapFolder), files)
}

function section(heading: string, items: readonly string[]): string {
  return items.length > 0 ? `! ${heading}\n${items.map((item) => `    ${item}\n`).join('')}` : ''
}

export function describeStaleCodeRefs(heading: string, staleCodeRefs: readonly StaleCodeRef[]): string {
  return section(heading, staleCodeRefs.map(({ card, codeRef }) => `${card}: ${codeRef}`))
}

export function describeBlindSpots(report: AffectedReport): string {
  return [
    section('may be missed, because these cards have no agent.codeRefs:', report.cardsWithoutCodeRefs),
    describeStaleCodeRefs('may be missed, because these codeRefs match no file:', report.staleCodeRefs),
    section('may be missed, because these shared patterns match no file:', report.staleSharedFiles),
    section(
      'changed, but no card names these files (for shared code, pass --shared <pattern> or choose the cards with capture --card):',
      report.unlinkedFiles,
    ),
    report.hint ? `! ${report.hint}\n` : '',
  ].join('')
}
