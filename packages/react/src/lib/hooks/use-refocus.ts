import { useLayoutEffect, useRef, type RefObject } from 'react'

export function useRefocus(container: RefObject<HTMLElement | null>, selector: string, state: unknown): void {
  const seen = useRef(state)
  useLayoutEffect(() => {
    if (seen.current === state) return
    seen.current = state
    if (document.activeElement === document.body) container.current?.querySelector<HTMLElement>(selector)?.focus()
  }, [container, selector, state])
}
