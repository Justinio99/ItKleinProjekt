import { describe, expect, it } from 'vitest'
import {
  SEASON_CONFIG,
  computeStandings,
  defaultSeasonForm,
  parsePlacement,
  pickDefaultSeason,
  placementPoints,
  schemeLabel,
  schemeOf,
  tournamentPoints,
  validateSeason,
} from '../src/lib/season'

const scheme = (over = {}) => schemeOf({ placement: [25, 20, 16, 13], participation: 1, bestOf: 0, ...over })
const day = (n) => new Date(2026, 0, n)
const T = (id, n, over = {}) => ({ id, name: `Turnier ${id}`, startAt: day(n), endAt: day(n + 1), countedRounds: 1, status: 'abgeschlossen', ...over })
// one confirmed single round per player: { uid, total }
const E = (rows) => rows.map(([uid, total, status = 'confirmed'], i) => ({ id: `${uid}_${i}`, uid, displayName: uid.toUpperCase(), total, aces: 0, status, hits: [] }))

describe('placementPoints', () => {
  it('uses the scheme per place and 0 beyond the list', () => {
    const s = scheme()
    expect([1, 2, 3, 4, 5].map((r) => placementPoints(r, 1, s))).toEqual([25, 20, 16, 13, 0])
  })
  it('shares points of the spanned places on a tie (average)', () => {
    const s = scheme()
    expect(placementPoints(2, 2, s)).toBe(18) // (20+16)/2
    expect(placementPoints(1, 3, s)).toBeCloseTo(20.33, 2) // (25+20+16)/3
    expect(placementPoints(4, 2, s)).toBe(6.5) // (13+0)/2
  })
  it('tieMode "same" pays the shared place to everybody', () => {
    expect(placementPoints(2, 2, scheme({ tieMode: 'same' }))).toBe(20)
  })
  it('adds participation points', () => {
    expect(tournamentPoints(1, 1, scheme())).toBe(26)
    expect(tournamentPoints(9, 1, scheme())).toBe(1)
    expect(tournamentPoints(9, 1, scheme({ participation: 0 }))).toBe(0)
  })
  it('default config: 25-20-16-13-11-10-9-8-7-6-5-4-3-2-1 + 1, all tournaments count', () => {
    expect([...SEASON_CONFIG.placementPoints]).toEqual([25, 20, 16, 13, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1])
    expect(SEASON_CONFIG.participationPoints).toBe(1)
    expect(SEASON_CONFIG.bestOf).toBe(0)
    const d = schemeOf(null)
    expect(d.placement).toHaveLength(15)
    expect(d.bestOf).toBe(0)
  })
})

describe('computeStandings', () => {
  const season = { placement: [25, 20, 16, 13], participation: 1, bestOf: 0 }

  it('sums placement + participation points over tournaments', () => {
    const tournaments = [T('a', 1), T('b', 10)]
    const entriesByTid = {
      a: E([['anna', 30], ['ben', 35], ['cara', 40]]),
      b: E([['ben', 31], ['anna', 38], ['cara', 45]]),
    }
    const { rows } = computeStandings({ season, tournaments, entriesByTid })
    // anna: 26 + 21 = 47, ben: 21 + 26 = 47, cara: 17 + 17 = 34
    expect(rows.map((r) => [r.uid, r.points, r.played, r.wins, r.bestPlace])).toEqual([
      ['anna', 47, 2, 1, 1],
      ['ben', 47, 2, 1, 1],
      ['cara', 34, 2, 0, 3],
    ])
    // equal points, wins and best place => shared rank
    expect(rows.map((r) => r.rank)).toEqual([1, 1, 3])
  })

  it('only confirmed entries count (pending, review and rejected are ignored)', () => {
    const entriesByTid = {
      a: E([['anna', 40], ['ben', 30, 'pending_marker'], ['cara', 31, 'review'], ['dan', 32, 'rejected']]),
    }
    const { rows } = computeStandings({ season, tournaments: [T('a', 1)], entriesByTid })
    expect(rows.map((r) => r.uid)).toEqual(['anna'])
    expect(rows[0].points).toBe(26)
  })

  it('ties in a tournament share the points', () => {
    const entriesByTid = { a: E([['anna', 30], ['ben', 35], ['cara', 35], ['dan', 50]]) }
    const { rows } = computeStandings({ season, tournaments: [T('a', 1)], entriesByTid })
    const by = Object.fromEntries(rows.map((r) => [r.uid, r]))
    expect(by.anna.points).toBe(26)
    expect(by.ben.points).toBe(19) // (20+16)/2 + 1
    expect(by.cara.points).toBe(19)
    expect(by.ben.results[0].place).toBe(2)
    expect(by.ben.results[0].tied).toBe(2)
    expect(by.dan.points).toBe(14) // 4th: 13 + 1
  })

  it('best N of M: only the best N results count, the rest is marked as dropped', () => {
    const s = { ...season, bestOf: 2 }
    const tournaments = [T('a', 1), T('b', 5), T('c', 9)]
    const entriesByTid = {
      a: E([['anna', 30], ['ben', 40]]), // anna 26, ben 21
      b: E([['anna', 40], ['ben', 30]]), // anna 21, ben 26
      c: E([['anna', 50], ['ben', 30], ['cara', 30]]), // ben/cara tie: 1st (25+20)/2+1 = 23.5, anna 3rd 17
    }
    const { rows } = computeStandings({ season: s, tournaments, entriesByTid })
    const by = Object.fromEntries(rows.map((r) => [r.uid, r]))
    expect(by.anna.points).toBe(47) // 26 + 21, the 17 is dropped
    expect(by.anna.played).toBe(3)
    expect(by.anna.droppedCount).toBe(1)
    expect(by.anna.results.find((r) => r.tid === 'c').counted).toBe(false)
    expect(by.ben.points).toBe(49.5) // 26 + 23.5 (21 dropped)
    expect(rows[0].uid).toBe('ben')
    expect(by.cara.points).toBe(23.5)
    expect(by.cara.played).toBe(1)
  })

  it('bestOf 0 counts everything', () => {
    const tournaments = [T('a', 1), T('b', 5), T('c', 9)]
    const entriesByTid = { a: E([['anna', 30]]), b: E([['anna', 30]]), c: E([['anna', 30]]) }
    const { rows } = computeStandings({ season, tournaments, entriesByTid })
    expect(rows[0].points).toBe(78)
    expect(rows[0].droppedCount).toBe(0)
  })

  it('tie-break: points, then wins, then best placement', () => {
    // anna: 1st (26) + 4th (14) = 40, ben: 2nd (21) + 2nd (21) = 42 -> ben first on points
    // cara/dan: both 36: cara 1st+0 pts? build explicit
    const s = { placement: [10, 8, 6, 4], participation: 0, bestOf: 0 }
    const tournaments = [T('a', 1), T('b', 5)]
    const entriesByTid = {
      a: E([['x', 30], ['y', 31], ['z', 32], ['w', 33]]), // x10 y8 z6 w4
      b: E([['w', 30], ['z', 31], ['y', 32], ['x', 33]]), // w10 z8 y6 x4
    }
    const { rows } = computeStandings({ season: s, tournaments, entriesByTid })
    // all have 14 points, 1 win each except y and z (0 wins) -> x, w (wins=1) before y, z
    expect(rows.map((r) => r.points)).toEqual([14, 14, 14, 14])
    expect(rows.slice(0, 2).map((r) => r.uid).sort()).toEqual(['w', 'x'])
    expect(rows.slice(2).map((r) => r.uid).sort()).toEqual(['y', 'z'])
    expect(rows.map((r) => r.rank)).toEqual([1, 1, 3, 3]) // x/w and y/z still equal (wins, best place)
  })

  it('best placement breaks a tie when wins are equal', () => {
    const s = { placement: [10, 8, 6, 4], participation: 0, bestOf: 0 }
    const tournaments = [T('a', 1), T('b', 5)]
    const entriesByTid = {
      a: E([['p', 30], ['q', 31], ['r', 40]]), // p10 q8 r6
      b: E([['r', 30], ['q', 31], ['p', 40]]), // r10 q8 p6
    }
    // p: 16 (1st,3rd), q: 16 (2nd,2nd), r: 16 (3rd,1st) -> wins p1 q0 r1 -> p, r (best 1) then q
    const { rows } = computeStandings({ season: s, tournaments, entriesByTid })
    expect(rows.map((r) => r.points)).toEqual([16, 16, 16])
    expect(rows.map((r) => r.uid)).toEqual(['p', 'r', 'q'])
    expect(rows.map((r) => r.rank)).toEqual([1, 1, 3])
  })

  it('only closed tournaments award points (unless includeOpen)', () => {
    const tournaments = [T('a', 1), T('b', 5, { status: 'offen' }), T('c', 9, { status: 'geplant' })]
    const entriesByTid = { a: E([['anna', 30]]), b: E([['anna', 30], ['ben', 31]]) }
    const normal = computeStandings({ season, tournaments, entriesByTid })
    expect(normal.rows.map((r) => [r.uid, r.points])).toEqual([['anna', 26]])
    expect(normal.tournaments.map((t) => t.counted)).toEqual([true, false, false])
    const live = computeStandings({ season, tournaments, entriesByTid, options: { includeOpen: true } })
    expect(live.rows.map((r) => [r.uid, r.points])).toEqual([['anna', 52], ['ben', 21]])
    expect(live.tournaments.every((t) => t.counted)).toBe(true)
  })

  it('a participant without a confirmed result earns nothing', () => {
    const { rows } = computeStandings({ season, tournaments: [T('a', 1)], entriesByTid: { a: [] } })
    expect(rows).toEqual([])
  })

  it('handles an empty season and a season with tournaments but no entries', () => {
    expect(computeStandings({ season, tournaments: [], entriesByTid: {} }).rows).toEqual([])
    const r = computeStandings({ season, tournaments: [T('a', 1)] })
    expect(r.rows).toEqual([])
    expect(r.tournaments).toHaveLength(1)
  })

  it('breakdown lists results in tournament order with place, points and score', () => {
    const tournaments = [T('b', 10), T('a', 1)]
    const entriesByTid = { a: E([['anna', 30]]), b: E([['anna', 33], ['ben', 30]]) }
    const { rows } = computeStandings({ season, tournaments, entriesByTid })
    const anna = rows.find((r) => r.uid === 'anna')
    expect(anna.results.map((r) => [r.tid, r.place, r.points, r.score])).toEqual([
      ['a', 1, 26, 30],
      ['b', 2, 21, 33],
    ])
    expect(anna.bestPlace).toBe(1)
  })

  it('uses the tournament\'s own counting rule (countedRounds) for the placement', () => {
    const t = T('a', 1, { countedRounds: 2 })
    const entries = [
      { id: '1', uid: 'anna', displayName: 'Anna', total: 30, aces: 0, status: 'confirmed' },
      { id: '2', uid: 'anna', displayName: 'Anna', total: 34, aces: 0, status: 'confirmed' },
      { id: '3', uid: 'ben', displayName: 'Ben', total: 28, aces: 0, status: 'confirmed' }, // only one round -> incomplete
    ]
    const { rows } = computeStandings({ season, tournaments: [t], entriesByTid: { a: entries } })
    expect(rows.map((r) => [r.uid, r.results[0].place])).toEqual([['anna', 1], ['ben', 2]])
  })
})

describe('forms and helpers', () => {
  it('parsePlacement accepts comma / space separated numbers', () => {
    expect(parsePlacement('25, 20,16 13')).toEqual([25, 20, 16, 13])
    expect(parsePlacement('12.5; 7.5')).toEqual([12.5, 7.5])
    expect(parsePlacement('')).toBeNull()
    expect(parsePlacement('25, x')).toBeNull()
    expect(parsePlacement('-1')).toBeNull()
    expect(parsePlacement('1001')).toBeNull()
    expect(parsePlacement(Array(31).fill(1).join(','))).toBeNull()
  })

  it('validateSeason', () => {
    const ok = defaultSeasonForm(2026)
    expect(validateSeason(ok)).toBe('')
    expect(validateSeason({ ...ok, name: ' ' })).toMatch(/Namen/)
    expect(validateSeason({ ...ok, year: 1990 })).toMatch(/Jahr/)
    expect(validateSeason({ ...ok, endDate: '2025-12-31' })).toMatch(/Enddatum/)
    expect(validateSeason({ ...ok, placement: 'a' })).toMatch(/Punkte pro Platz/)
    expect(validateSeason({ ...ok, participation: -1 })).toMatch(/Teilnahmepunkte/)
    expect(validateSeason({ ...ok, bestOf: 99 })).toMatch(/Turniere/)
    expect(validateSeason({ ...ok, status: 'x' })).toMatch(/Status/)
  })

  it('defaultSeasonForm follows SEASON_CONFIG', () => {
    const f = defaultSeasonForm(2027)
    expect(f.name).toBe('Saison 2027')
    expect(parsePlacement(f.placement)).toEqual([...SEASON_CONFIG.placementPoints])
    expect(f.status).toBe('aktiv')
  })

  it('schemeLabel', () => {
    expect(schemeLabel({ placement: [25, 20, 16, 13], participation: 1, bestOf: 3 })).toBe('Plätze 25-20-16… · +1 Teilnahme · beste 3 Turniere zählen')
    expect(schemeLabel({ placement: [5, 3], participation: 0, bestOf: 0 })).toBe('Plätze 5-3 · alle Turniere zählen')
  })

  it('pickDefaultSeason prefers the newest active season, else the newest archived one', () => {
    const s = [
      { id: '1', year: 2024, status: 'abgeschlossen' },
      { id: '2', year: 2025, status: 'abgeschlossen' },
      { id: '3', year: 2026, status: 'aktiv' },
    ]
    expect(pickDefaultSeason(s).id).toBe('3')
    expect(pickDefaultSeason(s.slice(0, 2)).id).toBe('2')
    expect(pickDefaultSeason([])).toBeNull()
  })
})
