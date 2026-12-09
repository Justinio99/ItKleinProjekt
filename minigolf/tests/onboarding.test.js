import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import {
  DEFERRED_ROUTES,
  ONBOARDING_KEY,
  clampIndex,
  readSeen,
  shouldAutoOpen,
  swipeDirection,
  writeSeen,
} from '../src/lib/onboarding'
import { useOnboardingStore } from '../src/stores/onboarding'

function memoryStorage() {
  const m = new Map()
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  }
}

describe('onboarding first-run logic', () => {
  it('uses a versioned localStorage key', () => {
    expect(ONBOARDING_KEY).toBe('mcbern.onboarding.v1')
  })

  it('is not seen on a fresh device and is seen after writing', () => {
    const s = memoryStorage()
    expect(readSeen(s)).toBe(false)
    writeSeen(s)
    expect(readSeen(s)).toBe(true)
    expect(s.getItem(ONBOARDING_KEY)).toBe('seen')
  })

  it('survives unavailable storage', () => {
    const broken = {
      getItem: () => { throw new Error('blocked') },
      setItem: () => { throw new Error('blocked') },
    }
    expect(readSeen(broken)).toBe(false)
    expect(() => writeSeen(broken)).not.toThrow()
  })

  it('opens automatically on a normal first start', () => {
    expect(shouldAutoOpen({ routeName: 'start', seen: false })).toBe(true)
    expect(shouldAutoOpen({ routeName: 'bahnen', seen: false })).toBe(true)
    expect(shouldAutoOpen({ routeName: 'training', seen: false })).toBe(true)
  })

  it('does not open again once seen', () => {
    expect(shouldAutoOpen({ routeName: 'start', seen: true })).toBe(false)
  })

  it.each(['join', 'live-play', 'live-ranking', 'turnier-live', 'play', 'ranking', 'gesperrt'])(
    'defers on deep link / game route %s',
    (routeName) => {
      expect(DEFERRED_ROUTES.has(routeName)).toBe(true)
      expect(shouldAutoOpen({ routeName, seen: false })).toBe(false)
    },
  )

  it('does not open during an active game', () => {
    expect(shouldAutoOpen({ routeName: 'start', seen: false, gameActive: true })).toBe(false)
    expect(shouldAutoOpen({ routeName: 'start', seen: false, liveActive: true })).toBe(false)
  })
})

describe('slide navigation helpers', () => {
  it('clamps the index', () => {
    expect(clampIndex(-1, 7)).toBe(0)
    expect(clampIndex(3, 7)).toBe(3)
    expect(clampIndex(9, 7)).toBe(6)
    expect(clampIndex(NaN, 7)).toBe(0)
  })

  it('detects horizontal swipes only', () => {
    expect(swipeDirection(-80, 5)).toBe(1) // left swipe -> next
    expect(swipeDirection(80, -5)).toBe(-1) // right swipe -> previous
    expect(swipeDirection(-20, 0)).toBe(0) // too short
    expect(swipeDirection(-60, 90)).toBe(0) // vertical scroll
  })
})

describe('onboarding store', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    globalThis.localStorage = memoryStorage()
  })

  it('marks the guide as seen when closed (skip or complete)', () => {
    const o = useOnboardingStore()
    o.openAuto()
    expect(o.open).toBe(true)
    o.close('skip', 2)
    expect(o.open).toBe(false)
    expect(readSeen()).toBe(true)
  })

  it('can be reopened manually after it was seen', () => {
    const o = useOnboardingStore()
    writeSeen()
    o.openManual()
    expect(o.open).toBe(true)
    expect(o.source).toBe('manual')
  })
})
