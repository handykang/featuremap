import { useSyncExternalStore } from 'react'
import { useViewSettings } from '../view-settings'

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)'

function subscribe(onChange: () => void): () => void {
  const query = window.matchMedia?.(REDUCED_MOTION_QUERY)
  query?.addEventListener('change', onChange)
  return () => query?.removeEventListener('change', onChange)
}

export function useIsDeviceMotionReduced(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia?.(REDUCED_MOTION_QUERY).matches ?? false,
    () => false,
  )
}

export function useReducedMotion(): boolean {
  const isDeviceReduced = useIsDeviceMotionReduced()
  const { isMotionReduced } = useViewSettings()
  return isDeviceReduced || isMotionReduced
}
