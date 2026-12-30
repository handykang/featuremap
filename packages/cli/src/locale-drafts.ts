import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import {
  FLOWS_DIR_NAME,
  isBlank,
  LOCALES_DIR_NAME,
  readText,
  type FeatureMapDocument,
  type Language,
  type LocaleFile,
  type ResolvedTarget,
  type TextPath,
} from '@featuremap/schema'
import { stringifyLike, writeAtomically } from './json-files.js'

const MAP_FILE = 'map.json'

export type JsonObject = { [key: string]: unknown }

export interface Draft {
  file: string
  absolute: string
  root: JsonObject
  content: JsonObject
  before: string
  text: string | null
}

export function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function openPlace(root: JsonObject, place: readonly string[]): JsonObject {
  return place.reduce<JsonObject>((current, key) => (current[key] ??= {}) as JsonObject, root)
}

async function openDraft({ file, absolute, place }: Pick<LocaleFile, 'file' | 'absolute' | 'place'>): Promise<Draft> {
  const text = await readFile(absolute, 'utf8').catch(() => null)
  const root = (text === null ? {} : JSON.parse(text)) as JsonObject
  const before = JSON.stringify(root)
  return { file, absolute, root, content: openPlace(root, place), before, text }
}

async function listFlowFiles(root: string): Promise<Map<string, string>> {
  const folder = path.join(root, FLOWS_DIR_NAME)
  const names = (await readdir(folder).catch(() => [])).filter((name) => name.endsWith('.json'))
  const entries = await Promise.all(names.map(async (name) => [(JSON.parse(await readFile(path.join(folder, name), 'utf8')) as { id: string }).id, name] as const))
  return new Map(entries)
}

export function removeText(tree: JsonObject, [key = '', ...rest]: TextPath): void {
  if (rest.length === 0) {
    delete tree[key]
    return
  }
  const child = tree[key]
  if (!isObject(child)) return
  removeText(child, rest)
  if (Object.keys(child).length === 0) delete tree[key]
}

export interface DraftPlaces {
  find: (path: TextPath) => Draft | undefined
  openFor: (text: { path: TextPath }) => Promise<Draft>
}

export async function planDrafts(target: ResolvedTarget, language: Language, document: FeatureMapDocument, files: readonly LocaleFile[]): Promise<{ drafts: Draft[]; places: DraftPlaces }> {
  const drafts = await Promise.all(files.map(openDraft))
  const flowFiles = target.kind === 'directory' ? await listFlowFiles(target.root) : new Map<string, string>()
  const flowOfCard = new Map(document.flows.flatMap(({ id, cards }) => cards.map((card) => [card.id, id] as const)))

  const defaultName = ([kind = '', id = '']: TextPath): string => {
    if (kind === 'flows' || kind === 'cards') return flowFiles.get(kind === 'flows' ? id : (flowOfCard.get(id) ?? '')) ?? MAP_FILE
    return kind === 'stories' || kind === 'replays' ? `${kind}.json` : MAP_FILE
  }
  const holds = (path: TextPath) => (draft: Draft) => {
    const parent = path.reduce<unknown>((tree, key) => (isObject(tree) ? tree[key] : undefined), draft.content)
    return parent !== undefined
  }
  const openFor = async ({ path: textPath }: { path: TextPath }): Promise<Draft> => {
    const owner = textPath.slice(0, 2)
    const home = ['flows', 'cards', 'stories', 'replays'].includes(textPath[0]!) ? drafts.find(holds(owner)) : drafts.find(holds(owner.slice(0, 1)))
    if (home) return home
    const file = target.kind === 'file' ? path.basename(target.entry) : `${LOCALES_DIR_NAME}/${language}/${defaultName(textPath)}`
    const known = drafts.find((draft) => draft.file === file)
    if (known) return known
    const place = target.kind === 'file' ? [LOCALES_DIR_NAME, language] : []
    const draft = await openDraft({ file, absolute: path.join(target.root, file), place })
    drafts.push(draft)
    return draft
  }
  const find = (textPath: TextPath) => {
    const places = drafts.filter(({ content }) => readText(content, textPath) !== undefined)
    return places.find(({ content }) => !isBlank(readText(content, textPath))) ?? places[0]
  }
  return { drafts, places: { find, openFor } }
}

export async function saveDraft({ absolute, root, content, before, text }: Draft): Promise<boolean> {
  if (JSON.stringify(root) === before) return false
  if (content.source !== undefined) {
    const { source } = content
    delete content.source
    content.source = source
  }
  await writeAtomically(absolute, stringifyLike(text ?? '\n', root))
  return true
}
