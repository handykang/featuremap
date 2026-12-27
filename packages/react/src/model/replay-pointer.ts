import type { ReplayAction, ReplayStep } from '@featuremap/schema/browser'
import { easeInOut, type Easing } from './replay-easing'
import type { Point } from './rounded-path'

export type ReplayInput = { kind: 'text'; text: string } | { kind: 'files'; first: string; more: number }

export interface ReplayPointer {
  position: Point
  isCursorVisible: boolean
  pressProgress: number | null
  input: ReplayInput | null
}

const GLIDE_SECONDS = 0.6
const PRESS_SECONDS = 0.7
const FILES_SHOWN_SECONDS = 1.1
const CENTER: Point = { x: 0.5, y: 0.5 }

function inputOf(action: ReplayAction, videoTime: number): ReplayInput | null {
  if (videoTime < action.at || action.type === 'click') return null
  if (action.type === 'choose-files') {
    if (videoTime > action.at + FILES_SHOWN_SECONDS) return null
    const [first = '', ...rest] = action.files
    return { kind: 'files', first, more: rest.length }
  }
  const characters = [...action.value]
  const typed = action.until > action.at ? (videoTime - action.at) / (action.until - action.at) : 1
  return { kind: 'text', text: characters.slice(0, Math.ceil(Math.min(1, typed) * characters.length)).join('') }
}

export function pointerAt(
  steps: readonly ReplayStep[],
  step: number,
  videoTime: number,
  ease: Easing = easeInOut,
): ReplayPointer {
  const current = steps[step]
  if (!current) return { position: CENTER, isCursorVisible: true, pressProgress: null, input: null }
  const { action } = current
  const previous = steps[step - 1]?.action
  const from = previous ?? CENTER
  const glide = ease(Math.min(1, Math.max(0, (videoTime - (action.at - GLIDE_SECONDS)) / GLIDE_SECONDS)))
  const isRestingOnTypedText = previous?.type === 'type' && glide === 0
  const isTyping = action.type === 'type' && videoTime >= action.at
  const press = (videoTime - action.at) / PRESS_SECONDS
  return {
    position: { x: from.x + (action.x - from.x) * glide, y: from.y + (action.y - from.y) * glide },
    isCursorVisible: !isTyping && !isRestingOnTypedText,
    pressProgress: press >= 0 && press < 1 ? press : null,
    input: inputOf(action, videoTime),
  }
}
