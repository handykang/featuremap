export type CanvasShortcut =
  | 'previous-card'
  | 'next-card'
  | 'toggle-focus'
  | 'fit-all'
  | 'zoom-in'
  | 'zoom-out'
  | 'escape'

type ShortcutKeyEvent = Pick<
  KeyboardEvent,
  'key' | 'code' | 'shiftKey' | 'metaKey' | 'ctrlKey' | 'altKey' | 'isComposing' | 'defaultPrevented'
>

const SHORTCUT_BY_KEY: Partial<Record<string, CanvasShortcut>> = {
  ArrowLeft: 'previous-card',
  ArrowRight: 'next-card',
  '0': 'fit-all',
  '+': 'zoom-in',
  '=': 'zoom-in',
  '-': 'zoom-out',
  _: 'zoom-out',
  Escape: 'escape',
}

export function resolveCanvasShortcut(event: ShortcutKeyEvent): CanvasShortcut | null {
  if (event.defaultPrevented || event.isComposing) return null
  if (event.metaKey || event.ctrlKey || event.altKey) return null
  if (event.shiftKey && event.code === 'Digit1') return 'fit-all'
  if (!event.shiftKey && event.code === 'KeyF') return 'toggle-focus'
  if (event.shiftKey && event.key.startsWith('Arrow')) return null
  return SHORTCUT_BY_KEY[event.key] ?? null
}

export function isStorylineShortcut(event: ShortcutKeyEvent): boolean {
  if (event.defaultPrevented || event.isComposing) return false
  return event.code === 'KeyS' && !event.shiftKey && !event.metaKey && !event.ctrlKey && !event.altKey
}

const KEYBOARD_OWNER_SELECTOR = [
  'input',
  'textarea',
  'select',
  '[contenteditable]:not([contenteditable="false"])',
  '[role="menu"]',
  '[role="listbox"]',
  '[role="tablist"]',
  '[role="dialog"]',
  '[aria-expanded="true"]',
].join(',')

export function acceptsCanvasShortcut(target: EventTarget | null, viewer: Element): boolean {
  if (!(target instanceof Element) || target === target.ownerDocument.body) return true
  if (target === target.ownerDocument.documentElement) return true
  return viewer.contains(target) && !target.closest(KEYBOARD_OWNER_SELECTOR)
}
