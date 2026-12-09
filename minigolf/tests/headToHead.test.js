import { describe, expect, it } from 'vitest'
import {
  comparableMembers,
  compareSides,
  compareValues,
  diffText,
  mySource,
  sideFromOwnStats,
  sideFromPublic,
  summaryText,
} from '../src/lib/headToHead'

const holes = (v) => Array.from({ length: 18 }, (_, i) => (typeof v === 'function' ? v(i) : v))

describe('comparableMembers (privacy: only opted-in publicStats)', () => {
  const club = [
    { uid: 'me', displayName: 'Ich', rounds: 5, avg: 40 },
    { uid: 'b', displayName: 'Beat', rounds: 3, avg: 42 },
    { uid: 'a', displayName: 'anna', rounds: 2, avg: 38 },
    { uid: 'z', displayName: 'Zoe', rounds: 0, avg: null }, // no rounds
    { uid: 'n', displayName: '', rounds: 4 }, // no display name
  ]
  it('excludes myself, members without rounds and docs without a display name', () => {
    expect(comparableMembers(club, 'me').map((m) => m.uid)).toEqual(['a', 'b'])
  })
  it('exposes only uid, display name, rounds and average', () => {
    const [first] = comparableMembers([{ uid: 'x', displayName: 'X', rounds: 1, avg: 30, email: 'x@y.z' }], 'me')
    expect(Object.keys(first).sort()).toEqual(['avg', 'displayName', 'rounds', 'uid'])
  })
  it('handles an empty list', () => {
    expect(comparableMembers(undefined, 'me')).toEqual([])
  })
})

describe('compareValues', () => {
  it('lower is better for strokes', () => {
    expect(compareValues(2, 3, true)).toBe(-1)
    expect(compareValues(3, 2, true)).toBe(1)
    expect(compareValues(2, 2, true)).toBe(0)
  })
  it('higher is better for aces', () => {
    expect(compareValues(5, 3, false)).toBe(-1)
  })
  it('null when a value is missing', () => {
    expect(compareValues(null, 3)).toBeNull()
    expect(compareValues(3, undefined)).toBeNull()
  })
})

describe('compareSides', () => {
  const me = sideFromPublic({ rounds: 10, avg: 39.5, best: 31, aces: 12, holeAvg: holes((i) => (i < 11 ? 2 : 3)) }, { name: 'Du', handicap: 4 })
  const them = sideFromPublic({ displayName: 'Beat', rounds: 4, avg: 41, best: 35, aces: 3, holeAvg: holes((i) => (i < 11 ? 2.5 : i < 15 ? 3 : 2.8)) })
  const c = compareSides(me, them)

  it('builds the metric rows; rounds are neutral', () => {
    const by = Object.fromEntries(c.metrics.map((m) => [m.key, m]))
    expect(by.rounds.winner).toBeNull()
    expect(by.avg.winner).toBe('me')
    expect(by.best.winner).toBe('me')
    expect(by.aces.winner).toBe('me')
    expect(by.handicap).toMatchObject({ me: 4, them: null, winner: null })
  })

  it('compares 18 holes and highlights the better side', () => {
    expect(c.holes).toHaveLength(18)
    expect(c.meBetter).toBe(11)
    expect(c.themBetter).toBe(3)
    expect(c.ties).toBe(4)
    expect(c.comparable).toBe(18)
    expect(c.summary).toBe('Du bist auf 11 von 18 Bahnen besser. Auf 4 Bahnen liegt ihr gleichauf.')
    expect(c.holes[0].diff).toBe('-0.5')
    expect(c.holes[16].diff).toBe('+0.2')
  })

  it('skips holes where one side has no data', () => {
    const a = sideFromPublic({ holeAvg: holes((i) => (i === 0 ? null : 2)) })
    const b = sideFromPublic({ displayName: 'X', holeAvg: holes(3) })
    const r = compareSides(a, b)
    expect(r.holes[0].winner).toBeNull()
    expect(r.comparable).toBe(17)
    expect(r.meBetter).toBe(17)
  })

  it('says when the opponent is better / equal', () => {
    const a = sideFromPublic({ holeAvg: holes(3) })
    const b = sideFromPublic({ displayName: 'Cara', holeAvg: holes(2) })
    expect(compareSides(a, b).summary).toBe('Cara ist auf 18 von 18 Bahnen besser.')
    const t = sideFromPublic({ displayName: 'Cara', holeAvg: holes(3) })
    expect(compareSides(a, t).summary).toBe('Auf allen 18 Bahnen liegt ihr gleichauf.')
    const half = sideFromPublic({ displayName: 'Dan', holeAvg: holes((i) => (i < 9 ? 4 : 2)) })
    expect(compareSides(a, half).summary).toBe('Kopf an Kopf: Ihr seid auf je 9 von 18 Bahnen besser.')
  })

  it('no hole data at all', () => {
    expect(summaryText({ meBetter: 0, themBetter: 0, ties: 0, comparable: 0, name: 'X' })).toBe(
      'Noch keine vergleichbaren Bahn-Schnitte.',
    )
  })
})

describe('my side source', () => {
  it('public when I am in the club ranking, own otherwise, none without rounds', () => {
    const club = [{ uid: 'me', displayName: 'Ich', rounds: 2 }]
    expect(mySource(club, 'me', 2)).toBe('public')
    expect(mySource(club, 'other', 3)).toBe('own')
    expect(mySource(club, 'other', 0)).toBe('none')
  })
  it('own stats map to a side', () => {
    const s = sideFromOwnStats({ rounds: 3, avg: 44.26, best: 40, aces: 1, holeAvg: holes(2.5) }, { handicap: 8 })
    expect(s).toMatchObject({ name: 'Du', rounds: 3, avg: 44.3, best: 40, aces: 1, handicap: 8 })
    expect(s.holeAvg).toHaveLength(18)
  })
})

describe('diffText', () => {
  it('formats with sign', () => {
    expect(diffText(2, 2)).toBe('±0')
    expect(diffText(2.26, 2)).toBe('+0.3')
    expect(diffText(1.5, 2)).toBe('-0.5')
    expect(diffText(null, 2)).toBe('–')
  })
})
