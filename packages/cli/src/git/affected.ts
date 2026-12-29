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
import { assetName, collectAssetReferences } from '../bundle.js'
import { CAPTURE_CONFIG_FILE, type AffectedSettings, type SharedFiles } from '../capture/config.js'
import { assertKnown } from '../capture/plan.js'
import { DEFAULT_SHOTS_DIR } from '../capture/store.js'
import {
  findBranchPoint,
  listChangedFiles,
  listFilesAt,
  listPresentFiles,
  listTrackedFiles,
  locateInRepository,
  openOtherRepository,
  openRepository,
  readFileAt,
  type Repository,
} from './repository.js'

export const CODE_OPTIONS = {
  repo: { type: 'string' },
  ignore: { type: 'string', multiple: true, default: [] as string[] },
  shared: { type: 'string', multiple: true, default: [] as string[] },
} as const

export const AFFECTED_OPTIONS = { since: { type: 'string' }, ...CODE_OPTIONS } as const

export interface CodeValues {
  repo?: string
  ignore: string[]
  shared: string[]
}

export interface AffectedValues extends CodeValues {
  since?: string
}

export interface CodeContext {
  command: string
  cwd: string
  settings: AffectedSettings | undefined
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
const IMAGE_EXTENSIONS = ['.png', '.webp', '.avif', '.jpg', '.jpeg']
const ASSET_FIELDS = ['image', 'video']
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
  const shotsFolder = `${inMap(DEFAULT_SHOTS_DIR)}/`
  const isShot = (file: string) => file.startsWith(shotsFolder) && IMAGE_EXTENSIONS.includes(path.posix.extname(file).toLowerCase())
  const extensionsByFolder = new Map<string, readonly string[]>([
    [inMap(VERSIONS_DIR_NAME), ['.json']],
    [inMap(REPLAYS_DIR_NAME), ['.json', '.webm']],
    ...(kind === 'directory' ? [FLOWS_DIR_NAME, STORIES_DIR_NAME].map((name) => [inMap(name), ['.json']] as const) : []),
  ])
  return (file) =>
    files.has(file) || isShot(file) || extensionsByFolder.get(path.posix.dirname(file))?.includes(path.posix.extname(file)) === true
}

async function listAssetsAt(repository: Repository, sha: string, { kind, entry }: ResolvedTarget, folder: string): Promise<string[]> {
  const inMap = (name: string) => path.posix.join(folder, name)
  const isPartOfMap = (file: string) =>
    file === inMap(path.basename(entry)) ||
    (kind === 'directory' && path.posix.dirname(file) === inMap(FLOWS_DIR_NAME) && path.posix.extname(file) === '.json')
  const parts = (await listFilesAt(repository, sha)).filter(isPartOfMap)
  const contents = await Promise.all(parts.map((file) => readFileAt(repository, sha, file)))
  return contents.flatMap((content) => listNamedAssets(content.toString())).map((name) => inMap(assetName(name)))
}

function listNamedAssets(json: string): string[] {
  const named: string[] = []
  try {
    JSON.parse(json, (key, value: unknown) => {
      if (ASSET_FIELDS.includes(key) && typeof value === 'string') named.push(value)
      return value
    })
  } catch {
    return []
  }
  return named
}

export async function openCode(repo: string | undefined, root: string, command: string): Promise<Repository> {
  return repo === undefined ? openRepository(root, command, `\n${REPO_HINT}`) : openOtherRepository(repo, command)
}

export function foldersOfCodeRefs(repository: Repository, mapFolder: string | null): string[] {
  return mapFolder === null ? [repository.folder] : [repository.folder, mapFolder]
}

export interface CodeOfMap {
  repository: Repository
  listCodeChangedSince: (sha: string) => Promise<string[]>
  findCardsChangedSince: (sha: string) => Promise<AffectedCards>
}

export async function openCodeOfMap(
  document: FeatureMapDocument,
  resolved: ResolvedTarget,
  values: CodeValues,
  { command, cwd, settings = {} }: CodeContext,
  filesBesideCode: readonly string[] = [],
): Promise<CodeOfMap> {
  const shared = [...(settings.shared ?? []), ...(values.shared.length > 0 ? [{ files: values.shared }] : [])]
  const flowIds = document.flows.map(({ id }) => id)
  assertKnown('flow in the capture config', shared.flatMap(({ flows }) => flows ?? []), flowIds, command)

  const repository = await openCode(values.repo && path.resolve(cwd, values.repo), resolved.root, command)
  const mapFolder = await locateInRepository(repository, resolved.root)
  const besideCode = new Set(await Promise.all(filesBesideCode.map((file) => locateFile(repository, file))))
  const folders = foldersOfCodeRefs(repository, mapFolder)
  const isMapFile = mapFolder === null ? () => false : recognizeMapFiles(document, resolved, mapFolder)

  const listCodeChangedSince = async (sha: string) => {
    const [changed, earlierAssets] = await Promise.all([
      listChangedFiles(repository, sha),
      mapFolder === null ? [] : listAssetsAt(repository, sha, resolved, mapFolder),
    ])
    const notCode = new Set([...besideCode, ...earlierAssets])
    return changed.filter((file) => !isMapFile(file) && !notCode.has(file))
  }
  const findCardsChangedSince = async (sha: string) => {
    const [codeFiles, trackedFiles] = await Promise.all([listCodeChangedSince(sha), listTrackedFiles(repository)])
    const ignored = new Set([...(settings.ignore ?? []), ...values.ignore].flatMap((pattern) => filesOfCodeRef(pattern, folders, codeFiles)))
    return findAffectedCards(document, {
      folders,
      changedFiles: codeFiles.filter((file) => !ignored.has(file)),
      allFiles: [...trackedFiles, ...codeFiles],
      shared,
    })
  }
  return { repository, listCodeChangedSince, findCardsChangedSince }
}

async function locateFile(repository: Repository, file: string): Promise<string | null> {
  const folder = await locateInRepository(repository, path.dirname(file))
  return folder === null ? null : path.posix.join(folder, path.basename(file))
}

export function hintAtCodeElsewhere(document: FeatureMapDocument, repo: string | undefined, { top }: Repository, staleCodeRefs: readonly StaleCodeRef[]): string | undefined {
  const codeRefCount = document.flows.flatMap(({ cards }) => cards.flatMap(({ agent }) => agent?.codeRefs ?? [])).length
  const isCodeElsewhere = repo === undefined && codeRefCount > 0 && staleCodeRefs.length === codeRefCount
  return isCodeElsewhere ? `no codeRef matches a file in ${top}: ${REPO_HINT}` : undefined
}

export async function reportAffectedCards(
  document: FeatureMapDocument,
  resolved: ResolvedTarget,
  values: AffectedValues,
  context: CodeContext,
): Promise<AffectedReport> {
  const { repository, findCardsChangedSince } = await openCodeOfMap(document, resolved, values, context)
  const { name, sha } = await findBranchPoint(repository, values.since, context.command)
  const affected = await findCardsChangedSince(sha)
  const hint = hintAtCodeElsewhere(document, values.repo, repository, affected.staleCodeRefs)
  return { since: name, sha, ...affected, ...(hint ? { hint } : {}) }
}

export async function findStaleCodeRefs(document: FeatureMapDocument, root: string, repo: string, command: string): Promise<StaleCodeRef[]> {
  const repository = await openOtherRepository(repo, command)
  const [files, mapFolder] = await Promise.all([listPresentFiles(repository), locateInRepository(repository, root)])
  return listStaleCodeRefs(document, foldersOfCodeRefs(repository, mapFolder), files)
}

export function section(heading: string, items: readonly string[]): string {
  return items.length > 0 ? `! ${heading}\n${items.map((item) => `    ${item}\n`).join('')}` : ''
}

export function describeStaleCodeRefs(heading: string, staleCodeRefs: readonly StaleCodeRef[]): string {
  return section(heading, staleCodeRefs.map(({ card, codeRef }) => `${card}: ${codeRef}`))
}

export function describeStaleSharedFiles(staleSharedFiles: readonly string[]): string {
  return section('may be missed, because these shared patterns match no file:', staleSharedFiles)
}

export function describeBlindSpots(report: AffectedReport): string {
  return [
    section('may be missed, because these cards have no agent.codeRefs:', report.cardsWithoutCodeRefs),
    describeStaleCodeRefs('may be missed, because these codeRefs match no file:', report.staleCodeRefs),
    describeStaleSharedFiles(report.staleSharedFiles),
    section(
      'changed, but no card names these files (for shared code, pass --shared <pattern> or choose the cards with capture --card):',
      report.unlinkedFiles,
    ),
    report.hint ? `! ${report.hint}\n` : '',
  ].join('')
}
