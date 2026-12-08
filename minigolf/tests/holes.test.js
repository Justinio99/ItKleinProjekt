import { describe, it, expect } from 'vitest'
import {
  mergeHoles,
  holeCounts,
  ownHoleStats,
  clubHoleStats,
  validateHoleInput,
  PLACEHOLDER_TIP,
  MIN_CLUB_MEMBERS,
} from '../src/lib/holes'
import { computeStats } from '../src/lib/stats'

const game = (holes) => ({ holes, total: holes.reduce((s, h) => s + (h || 0), 0), complete: true, date: new Date() })
const row = (v, n = 18) => Array.from({ length: n }, (_, i) => (typeof v === 'function' ? v(i) : v))

describe('mergeHoles', () => {
  it('always returns 18 holes with placeholders', () => {
    const h = mergeHoles({})
    expect(h).toHaveLength(18)
    expect(h[0]).toMatchObject({ number: 1, title: 'Bahn 1', tip: PLACEHOLDER_TIP, placeholder: true, photoUrl: null })
    expect(h[17].number).toBe(18)
  })
  it('overlays docs and keeps placeholders for empty fields', () => {
    const h = mergeHoles({ 3: { title: ' Looping ', tip: 'Langsam spielen', par: 3, difficulty: 4, photoUrl: 'https://x/y.jpg' }, 4: { title: '', tip: '  ' } })
    expect(h[2]).toMatchObject({ title: 'Looping', tip: 'Langsam spielen', par: 3, difficulty: 4, photoUrl: 'https://x/y.jpg', placeholder: false })
    expect(h[3]).toMatchObject({ title: 'Bahn 4', tip: PLACEHOLDER_TIP, placeholder: true })
  })
  it('ignores non-integer par/difficulty', () => {
    expect(mergeHoles({ 1: { tip: 'x', par: '3', difficulty: 2.5 } })[0]).toMatchObject({ par: null, difficulty: null })
  })
})

describe('own numbers', () => {
  const games = [game(row(2)), game(row((i) => (i === 0 ? 1 : 3))), { ...game(row(null)), complete: false, holes: [4, ...row(null, 17)] }]
  it('counts plays and aces per hole', () => {
    const c = holeCounts(games)
    expect(c.holeN[0]).toBe(3)
    expect(c.holeAces[0]).toBe(1)
    expect(c.holeN[5]).toBe(2)
    expect(c.holeAces[5]).toBe(0)
  })
  it('combines with computeStats', () => {
    const o = ownHoleStats(computeStats(games), holeCounts(games))
    expect(o[0]).toMatchObject({ number: 1, plays: 3, aces: 1, best: 1 })
    expect(o[0].avg).toBe(2.3)
    expect(o[0].aceRate).toBe(33.3)
    expect(o[5]).toMatchObject({ avg: 2.5, aceRate: 0 })
  })
  it('handles no games', () => {
    const o = ownHoleStats(computeStats([]), holeCounts([]))
    expect(o[0]).toMatchObject({ avg: null, plays: 0, aceRate: null })
  })
})

describe('clubHoleStats', () => {
  const member = (avg, n, aces = 0, extra = {}) => ({
    displayName: 'x', rounds: 5, holeAvg: row(avg), holeN: row(n), holeAces: row(aces), ...extra,
  })
  it('hides holes with fewer than the minimum members (privacy)', () => {
    const c = clubHoleStats([member(2, 5), member(3, 5)])
    expect(MIN_CLUB_MEMBERS).toBe(3)
    expect(c[0]).toMatchObject({ avg: null, hidden: true, members: 2 })
  })
  it('weights by number of plays', () => {
    const c = clubHoleStats([member(2, 10), member(4, 10), member(3, 20)])
    expect(c[0].avg).toBe(3)
    const w = clubHoleStats([member(2, 30), member(4, 10), member(3, 10)])
    expect(w[0].avg).toBe(2.6)
  })
  it('computes the ace rate from holeAces / holeN', () => {
    const c = clubHoleStats([member(2, 10, 1), member(2, 10, 0), member(2, 20, 4)])
    expect(c[0].aceRate).toBe(12.5)
  })
  it('falls back to round count for legacy docs (approx, no ace rate)', () => {
    const legacy = { displayName: 'old', rounds: 4, holeAvg: row(3) }
    const c = clubHoleStats([legacy, { ...legacy, rounds: 6 }, { ...legacy, holeAvg: row(2) }])
    expect(c[0].approx).toBe(true)
    expect(c[0].avg).toBe(2.7)
    expect(c[0].aceRate).toBeNull()
  })
  it('skips members who never played a hole (null avg / zero plays)', () => {
    const none = member(null, 0)
    const c = clubHoleStats([none, none, none, member(2, 3)])
    expect(c[0]).toMatchObject({ members: 1, avg: null })
  })
  it('works with an empty club', () => {
    expect(clubHoleStats([])).toHaveLength(18)
    expect(clubHoleStats(undefined)[0].avg).toBeNull()
  })
})

describe('validateHoleInput', () => {
  it('accepts valid input and normalises empty optionals', () => {
    const r = validateHoleInput(5, { title: ' Brücke ', tip: 'Mittig', par: '', difficulty: '3', photoUrl: '' })
    expect(r.ok).toBe(true)
    expect(r.value).toEqual({ number: 5, title: 'Brücke', tip: 'Mittig', par: null, difficulty: 3, photoUrl: null, photoPath: null })
  })
  it('rejects bad values', () => {
    expect(validateHoleInput(19, { title: '', tip: '' }).ok).toBe(false)
    expect(validateHoleInput(1, { tip: 'x'.repeat(501) }).ok).toBe(false)
    expect(validateHoleInput(1, { tip: '', par: 9 }).ok).toBe(false)
    expect(validateHoleInput(1, { tip: '', difficulty: 0 }).ok).toBe(false)
    expect(validateHoleInput(1, { tip: '', photoUrl: 'http://insecure/x.jpg' }).ok).toBe(false)
  })
  it('drops photoPath without photoUrl', () => {
    expect(validateHoleInput(1, { tip: '', photoPath: 'holes/1/a.jpg' }).value.photoPath).toBeNull()
  })
})
