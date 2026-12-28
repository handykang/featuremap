import { useCallback, useState } from 'react'

export interface FailedImages {
  hasFailed: (url: string) => boolean
  markFailed: (url: string) => void
}

export function useFailedImages(): FailedImages {
  const [failedUrls, setFailedUrls] = useState<ReadonlySet<string>>(() => new Set())
  const hasFailed = useCallback((url: string) => failedUrls.has(url), [failedUrls])
  const markFailed = useCallback((url: string) => setFailedUrls((known) => new Set(known).add(url)), [])
  return { hasFailed, markFailed }
}
