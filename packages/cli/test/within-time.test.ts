import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { withinTime } from '../src/within-time.js'

describe('withinTime', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('마감 안에 끝나면 값을 돌려준다', async () => {
    const work = new Promise<string>((resolve) => setTimeout(() => resolve('done'), 100))
    const result = withinTime(work, 1000, 'the thing')

    await vi.advanceTimersByTimeAsync(100)

    await expect(result).resolves.toBe('done')
  })

  it('마감을 넘기면 "gave up after Ns waiting for X" 에러로 거절한다', async () => {
    const work = new Promise<string>(() => {})
    const result = withinTime(work, 2500, 'the server')
    const assertion = expect(result).rejects.toThrow('gave up after 2.5s waiting for the server')

    await vi.advanceTimersByTimeAsync(2500)

    await assertion
  })

  it('마감 전에는 거절하지 않는다', async () => {
    const work = new Promise<string>(() => {})
    const onSettle = vi.fn()
    withinTime(work, 1000, 'X').then(onSettle, onSettle)

    await vi.advanceTimersByTimeAsync(999)

    expect(onSettle).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(onSettle).toHaveBeenCalledOnce()
  })

  it('작업이 먼저 실패하면 그 에러를 그대로 던진다', async () => {
    const work = Promise.reject(new Error('boom'))

    await expect(withinTime(work, 1000, 'X')).rejects.toThrow('boom')
  })

  it('성공하면 타이머를 정리한다', async () => {
    await withinTime(Promise.resolve(1), 1000, 'X')

    expect(vi.getTimerCount()).toBe(0)
  })

  it('작업이 실패해도 타이머를 정리한다', async () => {
    await withinTime(Promise.reject(new Error('boom')), 1000, 'X').catch(() => {})

    expect(vi.getTimerCount()).toBe(0)
  })

  it('마감으로 끝난 뒤에도 타이머가 남지 않는다', async () => {
    const result = withinTime(new Promise<void>(() => {}), 500, 'X')
    const assertion = expect(result).rejects.toThrow()

    await vi.advanceTimersByTimeAsync(500)
    await assertion

    expect(vi.getTimerCount()).toBe(0)
  })
})
