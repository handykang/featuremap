import type { ShownCheck, ShownChecks } from '@featuremap/schema/browser'
import { createContext, useContext } from 'react'
import { checksOfCard } from '../model/checks'
import { sourceCardId } from '../model/story-flow'

const ChecksContext = createContext<ShownChecks | null>(null)

export const ChecksProvider = ChecksContext.Provider

export function useAreChecksShown(): boolean {
  return useContext(ChecksContext) !== null
}

export function useCardChecks(cardId: string): readonly ShownCheck[] | null {
  const checks = useContext(ChecksContext)
  return checks && checksOfCard(checks, sourceCardId(cardId))
}
