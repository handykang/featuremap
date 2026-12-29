import type { FeatureMapDocument } from '@featuremap/schema'
import type { CoverageSettings } from '../capture/config.js'
import { filesOfCodeRef, foldersOfCodeRefs, openCode } from './affected.js'
import { listPresentFiles, locateInRepository } from './repository.js'

export interface ScreenFiles {
  total: number
  unlisted: string[]
  unmatchedPatterns: string[]
}

export async function findScreenFiles(
  { flows }: FeatureMapDocument,
  root: string,
  { screens, ignore = [] }: CoverageSettings,
  repo: string | undefined,
  command: string,
): Promise<ScreenFiles> {
  const repository = await openCode(repo, root, command)
  const [files, mapFolder] = await Promise.all([listPresentFiles(repository), locateInRepository(repository, root)])
  const folders = foldersOfCodeRefs(repository, mapFolder)
  const matchedBy = (patterns: readonly string[]) => new Set(patterns.flatMap((pattern) => filesOfCodeRef(pattern, folders, files)))

  const ignored = matchedBy(ignore)
  const listed = matchedBy(flows.flatMap(({ cards }) => cards.flatMap(({ agent }) => agent?.codeRefs ?? [])))
  const screenFiles = [...matchedBy(screens)].filter((file) => !ignored.has(file)).sort()
  return {
    total: screenFiles.length,
    unlisted: screenFiles.filter((file) => !listed.has(file)),
    unmatchedPatterns: screens.filter((pattern) => filesOfCodeRef(pattern, folders, files).length === 0),
  }
}

export function formatScreenFiles({ total, unlisted, unmatchedPatterns }: ScreenFiles): string {
  return [
    `screen files: ${total - unlisted.length}/${total} named by the codeRefs of a card\n`,
    unlisted.length > 0 ? `screen files that no card names: ${unlisted.length}\n${unlisted.map((file) => `  ${file}\n`).join('')}` : '',
    unmatchedPatterns.length > 0 ? `! these coverage.screens patterns match no file: ${unmatchedPatterns.join(', ')}\n` : '',
  ].join('')
}
