// @vitest-environment jsdom
import path from 'node:path'
import { loadFeatureMap } from '@featuremap/schema'
import '@testing-library/jest-dom/vitest'
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { installBrowserShims } from '../../../packages/react/test/browser-shims'
import { App } from '../src/App'

const answer = (status: number, body: unknown) => new Response(JSON.stringify(body), { status })

beforeAll(() => installBrowserShims())
beforeEach(() => vi.stubGlobal('fetch', vi.fn()))
afterEach(() => {
  cleanup()
  document.documentElement.lang = ''
  vi.unstubAllGlobals()
})

it('says it is loading until the map arrives', () => {
  vi.mocked(fetch).mockReturnValue(new Promise(() => {}))

  render(<App />)

  expect(screen.getByRole('status')).toHaveTextContent('Loading…')
})

it.each([
  ['the network is down', () => Promise.reject(new TypeError('Failed to fetch')), 'Failed to fetch'],
  ['the server answers 404', () => Promise.resolve(answer(404, {})), 'HTTP 404'],
  ['the answer is cut off', () => Promise.resolve(new Response('{"ok":tr')), 'JSON'],
])('says the map could not be loaded when %s', async (_, respond, reason) => {
  vi.mocked(fetch).mockImplementation(respond)

  render(<App />)

  expect(await screen.findByRole('heading')).toHaveTextContent('The map could not be loaded')
  expect(screen.getByRole('alert')).toHaveTextContent(reason)
})

it('opens the map when trying again works', async () => {
  const map = await loadFeatureMap(path.resolve(process.cwd(), 'examples/multi-file'))
  vi.mocked(fetch).mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce(answer(200, { ok: true, assetBase: './assets/', document: map }))
  render(<App />)

  await userEvent.click(await screen.findByRole('button', { name: 'Try again' }))

  expect(await screen.findAllByText(map.meta.name)).not.toHaveLength(0)
  expect(screen.queryByRole('alert')).toBeNull()
})

it('shows what to fix, without a retry button, when the map itself is wrong', async () => {
  vi.mocked(fetch).mockResolvedValue(answer(200, { ok: false, issues: [{ path: 'items[0].flow', message: 'unknown flow' }] }))

  render(<App />)

  expect(await screen.findByRole('heading')).toHaveTextContent('1 issue — fix the JSON and save to recover')
  expect(screen.getByRole('alert')).toHaveTextContent('unknown flow')
  expect(screen.queryByRole('button')).toBeNull()
})

it('keeps the keyboard on the retry button when it fails again', async () => {
  vi.mocked(fetch).mockRejectedValue(new TypeError('Failed to fetch'))
  render(<App />)

  await userEvent.click(await screen.findByRole('button', { name: 'Try again' }))

  expect(await screen.findByRole('button', { name: 'Try again' })).toHaveFocus()
  expect(fetch).toHaveBeenCalledTimes(2)
})

it('reports a broken save in the language of the map that is open', async () => {
  const korean = await loadFeatureMap(path.resolve(process.cwd(), 'examples/photosorter'))
  const events = new EventTarget()
  vi.stubGlobal('__FEATUREMAP_DEV__', true)
  vi.stubGlobal('EventSource', function () {
    return Object.assign(events, { close: () => {} })
  })
  vi.mocked(fetch)
    .mockResolvedValueOnce(answer(200, { ok: true, assetBase: './', document: { ...korean, meta: { ...korean.meta, lang: 'ko' } } }))
    .mockResolvedValueOnce(answer(200, { ok: false, issues: [{ path: 'flows', message: 'Required' }] }))
  render(<App />)
  await waitFor(() => expect(document.documentElement.lang).toBe('ko'))

  act(() => void events.dispatchEvent(new Event('update')))

  expect(await screen.findByRole('alert')).toHaveTextContent('문제 1개: JSON을 고치고 저장하면 다시 보입니다')
})
