export type ReplayShortcut = 'toggle' | 'previous-step' | 'next-step' | 'restart' | 'slower' | 'faster' | 'close'

type ReplayKeyEvent = Pick<
  KeyboardEvent,
  'key' | 'code' | 'metaKey' | 'ctrlKey' | 'altKey' | 'isComposing' | 'defaultPrevented'
>

const SHORTCUT_BY_KEY: Partial<Record<string, ReplayShortcut>> = {
  ' ': 'toggle',
  ArrowLeft: 'previous-step',
  ArrowRight: 'next-step',
  Home: 'restart',
  '<': 'slower',
  '>': 'faster',
  Escape: 'close',
}

export function resolveReplayShortcut(event: ReplayKeyEvent): ReplayShortcut | null {
  if (event.defaultPrevented || event.isComposing) return null
  if (event.metaKey || event.ctrlKey || event.altKey) return null
  if (event.code === 'KeyK') return 'toggle'
  return SHORTCUT_BY_KEY[event.key] ?? null
}

export function pressesFocusedButton(event: Pick<KeyboardEvent, 'key' | 'target'>): boolean {
  return event.key === ' ' && event.target instanceof Element && event.target.closest('button, [role="button"]') !== null
}

export function neighborSpeed(speeds: readonly number[], current: number, direction: 1 | -1): number {
  const index = speeds.indexOf(current) + direction
  return speeds[Math.min(speeds.length - 1, Math.max(0, index))] ?? current
}
