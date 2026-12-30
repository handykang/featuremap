// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { FilmAreaEditor, moveArea, resizeArea } from '../src/components/FilmAreaEditor'
import StoryFilm from '../src/components/StoryFilm'
import type { Rect } from '../src/model/minimap'
import { installBrowserShims } from './browser-shims'

const AREA: Rect = { x: 0.25, y: 0.25, width: 0.5, height: 0.5 }

describe('changing the area by hand', () => {
  it.each([
    { name: 'left edge', dx: -9, dy: 0, moved: { ...AREA, x: 0 } },
    { name: 'bottom right', dx: 9, dy: 9, moved: { ...AREA, x: 0.5, y: 0.5 } },
  ])('keeps its size at the $name', ({ dx, dy, moved }) => {
    expect(moveArea(AREA, dx, dy)).toEqual(moved)
  })

  it.each([
    { name: 'grows only to the edge', corner: { x: 1, y: 1 }, dx: 9, dy: 9, resized: { x: 0.25, y: 0.25, width: 0.75, height: 0.75 } },
    { name: 'keeps the opposite corner', corner: { x: 0, y: 0 }, dx: -9, dy: -9, resized: { x: 0, y: 0, width: 0.75, height: 0.75 } },
    { name: 'never disappears', corner: { x: 1, y: 1 }, dx: -9, dy: -9, resized: { x: 0.25, y: 0.25, width: 0.08, height: 0.08 } },
  ])('$name', ({ corner, dx, dy, resized }) => {
    expect(resizeArea(AREA, corner, dx, dy)).toEqual(resized)
  })
})

describe('the area editor', () => {
  afterEach(cleanup)

  it('works with the keyboard and keeps Escape to itself', () => {
    const onChange = vi.fn()
    const onDone = vi.fn()
    const onKeyOutside = vi.fn()
    document.addEventListener('keydown', onKeyOutside)
    render(<FilmAreaEditor picture={{ x: 0, y: 0, width: 10, height: 10 }} film={{ width: 10, height: 10 }} area={AREA} onChange={onChange} onDone={onDone} />)
    const area = screen.getByRole('button', { name: /^Area to enlarge/ })

    fireEvent.keyDown(area, { key: 'ArrowRight' })
    fireEvent.keyDown(area, { key: 'ArrowDown', shiftKey: true })
    fireEvent.keyDown(area, { key: 'Escape' })
    document.removeEventListener('keydown', onKeyOutside)

    expect(onChange.mock.calls).toEqual([[{ ...AREA, x: 0.27 }], [{ ...AREA, height: 0.52 }]])
    expect(onDone).toHaveBeenCalledOnce()
    expect(onKeyOutside).not.toHaveBeenCalled()
  })
})

describe('a browser that cannot draw', () => {
  beforeAll(() => installBrowserShims())
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  })
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('says so and offers nothing to save', async () => {
    render(
      <StoryFilm heading="Moa" versionLabel="v1.0.0" panels={[]} fallbackAspect={1.6} mode="light" fileName="moa" description="" chosenAreas={new Map()} onChooseAreas={() => {}} />,
    )

    expect(await screen.findByText('Could not export. Try another browser.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save GIF' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Save video' })).toBeDisabled()
  })
})
