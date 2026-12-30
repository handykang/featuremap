import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { LOCALES_DIR_NAME, VERSIONS_DIR_NAME, type FeatureMapDocument, type ResolvedTarget } from '@featuremap/schema'
import { isLocalImage, resolveAssetPath } from '../bundle.js'
import { flowFiles } from '../capture/store.js'
import { stringifyLike, writeAtomically } from '../json-files.js'
import { isObject, type JsonObject } from '../locale-drafts.js'

export interface ImageUse {
  image: string
  file: string
  column: string
  view: JsonObject
  isReleased: boolean
}

interface MapFile {
  file: string
  isReleased: boolean
}

export interface OpenMapFile {
  save: () => Promise<void>
  uses: ImageUse[]
}

async function listJson(folder: string): Promise<string[]> {
  const names = await readdir(folder).catch(() => [])
  return names.filter((name) => name.endsWith('.json')).map((name) => path.join(folder, name))
}

function listSnapshotReferences(root: string, entry: JsonObject): string[] {
  const versions = Array.isArray(entry.versions) ? entry.versions : []
  return versions.flatMap((version: unknown) => {
    if (!isObject(version)) return []
    if (typeof version.snapshot === 'string') return [path.resolve(root, version.snapshot)]
    return version.snapshot === undefined ? [path.join(root, VERSIONS_DIR_NAME, `${String(version.version)}.json`)] : []
  })
}

async function listMapFiles(map: ResolvedTarget): Promise<MapFile[]> {
  const { root, entry, kind } = map
  const references = listSnapshotReferences(root, JSON.parse(await readFile(entry, 'utf8')) as JsonObject)
  const languages = kind === 'file' ? [] : await readdir(path.join(root, LOCALES_DIR_NAME)).catch(() => [])
  const locales = await Promise.all(languages.map((language) => listJson(path.join(root, LOCALES_DIR_NAME, language))))
  const current = new Set([entry, ...(await flowFiles(map)), ...locales.flat()])
  return [...[...current].map((file) => ({ file, isReleased: false })), ...[...new Set(references)].map((file) => ({ file, isReleased: true }))]
}

function listUses(root: string, value: unknown, isReleased: boolean): ImageUse[] {
  if (Array.isArray(value)) return value.flatMap((item) => listUses(root, item, isReleased))
  if (!isObject(value)) return []
  return Object.entries(value).flatMap(([key, child]) => {
    const deeper = listUses(root, child, isReleased || key === 'versions')
    if (key !== 'views' || !isObject(child)) return deeper
    const own = Object.entries(child).flatMap(([column, view]): ImageUse[] => {
      if (!isObject(view) || typeof view.image !== 'string' || !isLocalImage(view.image)) return []
      const file = resolveAssetPath(root, view.image)
      return file ? [{ image: view.image, file, column, view, isReleased }] : []
    })
    return [...own, ...deeper]
  })
}

export async function openMapFiles(map: ResolvedTarget): Promise<OpenMapFile[]> {
  const files = await listMapFiles(map)
  const opened = await Promise.all(
    files.map(async ({ file, isReleased }) => {
      const text = await readFile(file, 'utf8').catch(() => null)
      if (text === null) return []
      const root = JSON.parse(text) as unknown
      const before = JSON.stringify(root)
      const save = async () => {
        if (JSON.stringify(root) !== before) await writeAtomically(file, stringifyLike(text, root))
      }
      return [{ save, uses: listUses(map.root, root, isReleased) }]
    }),
  )
  return opened.flat()
}

export function groupByFile(uses: readonly ImageUse[]): Map<string, ImageUse[]> {
  const byFile = new Map<string, ImageUse[]>()
  for (const use of uses) byFile.set(use.file, [...(byFile.get(use.file) ?? []), use])
  return byFile
}

export function canBeCaptured({ meta }: FeatureMapDocument, { column }: ImageUse): boolean {
  return meta.columns.some(({ key, kind }) => key === column && kind === 'web')
}
