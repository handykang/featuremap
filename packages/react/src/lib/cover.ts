import { createContext, useContext, useMemo } from 'react'
import type { CoverChoice } from '../model/cover'
import { useIsPhone } from './phone'
import { useIsReader } from './reader'

const CoverColumnContext = createContext<string | null>(null)

export const CoverColumnProvider = CoverColumnContext.Provider

export function useCoverChoice(): CoverChoice {
  const columnKey = useContext(CoverColumnContext)
  const isReader = useIsReader()
  const isPhone = useIsPhone() && isReader
  return useMemo(() => ({ columnKey, isPhone }), [columnKey, isPhone])
}
