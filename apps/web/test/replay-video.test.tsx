// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { installBrowserShims } from '../../../packages/react/test/browser-shims'
import { HOME_CONTENT } from '../src/home/content'
import { ReplayVideo } from '../src/home/ReplayVideo'

type Playback = 'allowed' | 'needs a tap' | 'broken'

function installPlayer(playback: Playback) {
  const player = { playback, isHandlingTap: false, isPaused: true, error: null as MediaError | null, sources: [] as string[] }
  const media = HTMLMediaElement.prototype
  vi.spyOn(media, 'paused', 'get').mockImplementation(() => player.isPaused)
  Object.defineProperty(media, 'error', { configurable: true, get: () => player.error })
  vi.spyOn(media, 'src', 'set').mockImplementation(function (this: HTMLMediaElement, source) {
    this.setAttribute('src', source)
    player.sources.push(source)
    player.error = null
    fireEvent(this, new Event('emptied'))
  })
  vi.spyOn(media, 'pause').mockImplementation(function (this: HTMLMediaElement) {
    if (player.isPaused) return
    player.isPaused = true
    fireEvent.pause(this)
  })
  vi.spyOn(media, 'play').mockImplementation(async function (this: HTMLMediaElement) {
    if (player.playback === 'needs a tap' && !player.isHandlingTap) throw new DOMException('blocked', 'NotAllowedError')
    player.isPaused = false
    if (player.playback === 'broken') {
      player.error = { code: 4 } as MediaError
      fireEvent.error(this)
      throw new DOMException('broken', 'NotSupportedError')
    }
    fireEvent.playing(this)
  })
  return player
}

async function openPage(playback: Playback, isInView = true) {
  vi.stubGlobal('IntersectionObserver', class {
    constructor(private readonly notify: (entries: { isIntersecting: boolean }[]) => void) {}
    observe() { this.notify([{ isIntersecting: isInView }]) }
    disconnect() {}
  })
  const player = installPlayer(playback)
  const page = (theme: 'light' | 'dark') => <ReplayVideo language="en" theme={theme} text={HOME_CONTENT.en.replayVideo} />
  const { container, rerender } = render(page('light'))
  await act(async () => undefined)
  return {
    player,
    video: container.querySelector('video')!,
    tap: async () => {
      const button = screen.getByRole('button')
      const mark = (isHandlingTap: boolean) => () => { player.isHandlingTap = isHandlingTap }
      window.addEventListener('click', mark(true), { capture: true, once: true })
      window.addEventListener('click', mark(false), { once: true })
      await act(async () => button.click())
    },
    changeTheme: () => act(async () => rerender(page('dark'))),
    label: () => screen.getByRole('button').textContent,
  }
}

describe('intro video button', () => {
  beforeEach(() => installBrowserShims())

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('plays on the first tap when the device blocked autoplay', async () => {
    const { player, tap, label } = await openPage('needs a tap')
    const labelBeforeTap = label()

    await tap()

    expect(labelBeforeTap).toBe('Play')
    expect(player.isPaused).toBe(false)
    expect(label()).toBe('Pause')
  })

  it('plays again after the device paused it by itself', async () => {
    const { player, video, tap, label } = await openPage('allowed')
    await tap()
    await tap()
    act(() => video.pause())
    const labelAfterPause = label()

    await tap()

    expect(labelAfterPause).toBe('Play')
    expect(player.isPaused).toBe(false)
    expect(label()).toBe('Pause')
  })

  it('works while most of the video is scrolled out of view', async () => {
    const { player, tap, label } = await openPage('allowed', false)
    const labels = [label()]

    await tap()
    labels.push(label())
    await tap()
    labels.push(label())

    expect(labels).toEqual(['Play', 'Pause', 'Play'])
    expect(player.isPaused).toBe(true)
  })

  it('loads the video again when a tap follows a failed load', async () => {
    const { player, tap, label } = await openPage('broken')
    const labelAfterFailure = label()
    player.playback = 'allowed'

    await tap()

    expect(labelAfterFailure).toBe('Play')
    expect(player.sources).toHaveLength(2)
    expect(label()).toBe('Pause')
  })

  it('stops saying it plays when the video of the new theme is blocked', async () => {
    const { player, changeTheme, tap, label } = await openPage('allowed')
    player.playback = 'needs a tap'
    player.isPaused = true

    await changeTheme()
    const labelAfterChange = label()
    await tap()

    expect(labelAfterChange).toBe('Play')
    expect(label()).toBe('Pause')
  })

  it('stops saying it plays when loading fails halfway', async () => {
    const { video, label } = await openPage('allowed')
    const labelWhilePlaying = label()

    fireEvent.error(video)

    expect(labelWhilePlaying).toBe('Pause')
    expect(label()).toBe('Play')
  })
})
