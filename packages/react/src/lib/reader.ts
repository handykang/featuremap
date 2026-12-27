import { createContext, useContext } from 'react'

const ReaderContext = createContext(false)

export const ReaderProvider = ReaderContext.Provider

export function useIsReader(): boolean {
  return useContext(ReaderContext)
}
