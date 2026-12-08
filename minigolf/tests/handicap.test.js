import { describe, expect, it } from 'vitest'
import {
  HANDICAP_CONFIG,
  computeHandicap,
  countedRounds,
  formatHandicap,
  handicapHistory,
  netScore,
  normalizeRound,
  parseManualHandicap,
  rankPlayers,
} from '../src/lib/handicap'

const day = (n) => new Date(2026, 0, n)

describe('computeHandicap', () => {
  it('has no value without counted rounds', () => {
    const h = computeHandicap([])
    expect(h.value).toBeNull()
    expect(h.provisional).toBe(true)
    expect(h.countedRounds).toBe(0)
  })

  it('is provisional with fewer than 3 rounds and uses all available rounds', () => {
    const h = computeHandicap([40, 44])
    expect(h.value).toBe(6) // (40 + 44) / 2 − 36
    expect(h.provisional).toBe(true)
  })

  it('is established from 3 counted rounds on', () => {
    const h = computeHandicap([40, 44, 42])
    expect(h.value).toBe(6)
    expect(h.provisional).toBe(false)
  })

  it('averages the best 4 of the last 8 rounds', () => {
    // last 8: 42, 38, 50, 36, 44, 39, 41, 37 → best 4: 36, 37, 38, 39 → avg 37.5
    const h = computeHandicap([60, 42, 38, 50, 36, 44, 39, 41, 37])
    expect(h.roundsInWindow).toBe(8)
    expect(h.bestCount).toBe(4)
    expect(h.value).toBe(1.5)
  })

  it('ignores rounds older than the last 8', () => {
    const withOld = computeHandicap([18, 18, 18, 50, 50, 50, 50, 50, 50, 50, 50])
    expect(withOld.value).toBe(14)
  })

  it('rounds to 1 decimal', () => {
    const h = computeHandicap([40, 41, 41])
    expect(h.value).toBe(4.7) // 40.666… − 36 = 4.666…
  })

  it('caps at the maximum', () => {
    expect(computeHandicap([100, 110, 120]).value).toBe(HANDICAP_CONFIG.maxHandicap)
  })

  it('allows negative handicaps down to the minimum', () => {
    expect(computeHandicap([30, 31, 32]).value).toBe(-5)
    expect(computeHandicap([18, 18, 18]).value).toBe(HANDICAP_CONFIG.minHandicap)
  })

  it('uses a configurable reference score', () => {
    const h = computeHandicap([40, 40, 40], { referenceScore: 40 })
    expect(h.value).toBe(0)
    expect(h.referenceScore).toBe(40)
  })

  it('limits movement per round when configured', () => {
    const rounds = [40, 40, 40, 60, 60, 60, 60, 60, 60, 60, 60]
    const unlimited = computeHandicap(rounds)
    const limited = computeHandicap(rounds, { maxChangePerRound: 2 })
    expect(unlimited.value).toBe(24)
    // start 4, then at most +2 per counted round → after 11 rounds max 4 + 8*2 = 20
    expect(limited.value).toBeLessThanOrEqual(20)
    const hist = handicapHistory(rounds, { maxChangePerRound: 2 })
    for (let i = 1; i < hist.length; i++) {
      expect(Math.abs(hist[i].handicap - hist[i - 1].handicap)).toBeLessThanOrEqual(2)
    }
  })
})

describe('counted rounds', () => {
  it('reads legacy Firestore docs and skips incomplete rounds', () => {
    const full = {
      id: 'a',
      createdAt: { seconds: day(1).getTime() / 1000 },
      caclHits: 45,
      playedGame: [{ track: Array.from({ length: 18 }, (_, i) => ({ trackId: i + 1, hits: 2, played: true })) }],
    }
    full.playedGame[0].track[0].hits = 11 // make sum 45
    const partial = {
      id: 'b',
      createdAt: day(2),
      caclHits: 20,
      playedGame: [
        { track: Array.from({ length: 18 }, (_, i) => ({ trackId: i + 1, hits: i < 10 ? 2 : 0, played: i < 10 })) },
      ],
    }
    const r = normalizeRound(full)
    expect(r.holes).toBe(18)
    expect(r.score).toBe(45)
    expect(r.date.getTime()).toBe(day(1).getTime())
    expect(countedRounds([full, partial]).map((x) => x.id)).toEqual(['a'])
  })

  it('sorts by date', () => {
    const rounds = [
      { id: 'new', date: day(9), score: 50 },
      { id: 'old', date: day(1), score: 40 },
    ]
    expect(countedRounds(rounds).map((r) => r.id)).toEqual(['old', 'new'])
  })

  it('drops implausible scores', () => {
    expect(countedRounds([0, 5, 40, 200])).toHaveLength(1)
  })
})

describe('history', () => {
  it('returns one point per counted round', () => {
    const hist = handicapHistory([
      { date: day(1), score: 40 },
      { date: day(2), score: 44 },
      { date: day(3), score: 42 },
    ])
    expect(hist.map((p) => p.handicap)).toEqual([4, 6, 6])
    expect(hist.map((p) => p.provisional)).toEqual([true, true, false])
  })
})

describe('manual handicap and net score', () => {
  it('parses manual input with comma or dot', () => {
    expect(parseManualHandicap('4,5')).toBe(4.5)
    expect(parseManualHandicap(' 7 ')).toBe(7)
    expect(parseManualHandicap('-2')).toBe(-2)
    expect(parseManualHandicap('')).toBeNull()
    expect(parseManualHandicap('abc')).toBeNull()
  })

  it('clamps manual input', () => {
    expect(parseManualHandicap('99')).toBe(36)
    expect(parseManualHandicap('-50')).toBe(-10)
  })

  it('computes net = gross − handicap', () => {
    expect(netScore(45, 4.5)).toBe(40.5)
    expect(netScore(30, -2)).toBe(32)
    expect(netScore(45, null)).toBe(45)
  })

  it('formats handicaps', () => {
    expect(formatHandicap(4.5)).toBe('4.5')
    expect(formatHandicap(-2)).toBe('−2.0')
    expect(formatHandicap(null)).toBe('–')
  })
})

describe('rankPlayers', () => {
  const entries = [
    { id: 1, name: 'Anna', gross: 40, handicap: 2 },
    { id: 2, name: 'Ben', gross: 52, handicap: 16 },
    { id: 3, name: 'Gast', gross: 45, handicap: null },
  ]

  it('ranks by gross in gross mode', () => {
    const r = rankPlayers(entries, 'gross')
    expect(r.map((e) => e.name)).toEqual(['Anna', 'Gast', 'Ben'])
    expect(r.map((e) => e.rank)).toEqual([1, 2, 3])
  })

  it('ranks by net in net mode; players without handicap use gross', () => {
    const r = rankPlayers(entries, 'net')
    // Anna 38, Ben 36, Gast 45 (gross)
    expect(r.map((e) => e.name)).toEqual(['Ben', 'Anna', 'Gast'])
    expect(r.find((e) => e.name === 'Gast').hasHandicap).toBe(false)
  })

  it('shares ranks on ties', () => {
    const r = rankPlayers(
      [
        { id: 1, name: 'A', gross: 40, handicap: 0 },
        { id: 2, name: 'B', gross: 42, handicap: 2 },
        { id: 3, name: 'C', gross: 50, handicap: 0 },
      ],
      'net',
    )
    expect(r.map((e) => e.rank)).toEqual([1, 1, 3])
  })
})
