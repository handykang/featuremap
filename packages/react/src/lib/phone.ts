import { useSyncExternalStore } from 'react'

const PHONE_QUERY = '(max-width: 639.98px)'

export function isPhoneScreen(): boolean {
  return typeof window !== 'undefined' && (window.matchMedia?.(PHONE_QUERY).matches ?? false)
}

function subscribe(onChange: () => void): () => void {
  const query = window.matchMedia?.(PHONE_QUERY)
  query?.addEventListener('change', onChange)
  return () => query?.removeEventListener('change', onChange)
}

export function useIsPhone(): boolean {
  return useSyncExternalStore(subscribe, isPhoneScreen, () => false)
}
