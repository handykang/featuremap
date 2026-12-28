import type { CardCheck, FeatureMapDocument, ResolvedTarget, RunFreshness } from '@featuremap/schema'
import { hintAtCodeElsewhere, openCodeOfMap, type AffectedCards, type CodeContext, type CodeOfMap, type CodeValues } from './affected.js'
import { findSha, NoRepositoryError } from './repository.js'

type CheckOfCard = Pick<CardCheck, 'to' | 'commit'> & { from: string }

export interface FreshnessJudge {
  judge: (check: CheckOfCard) => RunFreshness
  staleSharedFiles: string[]
  hint?: string
}

function judgeFreshness({ from, to }: CheckOfCard, changes: AffectedCards): RunFreshness {
  const ends = [...new Set([from, to])]
  const files = [...new Set(changes.cards.filter(({ id }) => ends.includes(id)).flatMap((card) => card.files))].sort()
  if (files.length > 0) return { status: 'stale', files }
  const withoutCodeRefs = ends.filter((id) => changes.cardsWithoutCodeRefs.includes(id))
  if (withoutCodeRefs.length > 0) return { status: 'unknown', reason: 'no-code-refs', cards: withoutCodeRefs }
  const unmatched = ends.filter((id) => changes.staleCodeRefs.some(({ card }) => card === id))
  if (unmatched.length > 0) return { status: 'unknown', reason: 'unmatched-code-refs', cards: unmatched }
  return { status: 'fresh' }
}

async function openCodeIfAny(open: () => Promise<CodeOfMap>): Promise<CodeOfMap | null> {
  return open().catch((error: unknown) => {
    if (error instanceof NoRepositoryError) return null
    throw error
  })
}

export async function openFreshnessJudge(
  document: FeatureMapDocument,
  resolved: ResolvedTarget,
  values: CodeValues,
  context: CodeContext,
  { commits, recordFiles }: { commits: readonly string[]; recordFiles: readonly string[] },
): Promise<FreshnessJudge> {
  const code = await openCodeIfAny(() => openCodeOfMap(document, resolved, values, context, recordFiles))
  if (!code) return { judge: () => ({ status: 'unknown', reason: 'no-repository' }), staleSharedFiles: [] }

  const changesByCommit = new Map<string, AffectedCards>()
  for (const commit of new Set(commits)) {
    if (await findSha(code.repository, commit)) changesByCommit.set(commit, await code.findCardsChangedSince(commit))
  }
  const [anyChanges] = changesByCommit.values()
  const hint = anyChanges && hintAtCodeElsewhere(document, values.repo, code.repository, anyChanges.staleCodeRefs)
  return {
    judge: (check) => {
      if (check.commit === undefined) return { status: 'unknown', reason: 'no-commit' }
      const changes = changesByCommit.get(check.commit)
      return changes ? judgeFreshness(check, changes) : { status: 'unknown', reason: 'commit-not-found' }
    },
    staleSharedFiles: [...new Set([...changesByCommit.values()].flatMap(({ staleSharedFiles }) => staleSharedFiles))],
    ...(hint ? { hint } : {}),
  }
}
