import { describe, expect, it, vi, afterEach } from 'vitest'
import { assertOnline, isOnline, settleWithin, timedOut, OFFLINE_TEXT } from '../src/lib/offline'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('settleWithin', () => {
  it('returns the result when the promise settles in time', async () => {
    expect(await settleWithin(Promise.resolve(42), 50)).toBe(42)
  })

  it('reports a timeout instead of hanging (queued offline write)', async () => {
    vi.useFakeTimers()
    const never = new Promise(() => {})
    const p = settleWithin(never, 5000)
    await vi.advanceTimersByTimeAsync(5000)
    expect(timedOut(await p)).toBe(true)
  })

  it('still rejects when the promise rejects in time (e.g. permission denied)', async () => {
    await expect(settleWithin(Promise.reject(new Error('nope')), 50)).rejects.toThrow('nope')
  })
})

describe('assertOnline', () => {
  it('throws a German message while offline', () => {
    vi.stubGlobal('navigator', { onLine: false })
    expect(isOnline()).toBe(false)
    expect(() => assertOnline()).toThrow(OFFLINE_TEXT)
  })

  it('passes while online', () => {
    vi.stubGlobal('navigator', { onLine: true })
    expect(() => assertOnline()).not.toThrow()
  })
})
