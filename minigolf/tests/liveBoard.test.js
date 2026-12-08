import { describe, expect, it } from 'vitest'
import { buildLiveBoard, formatGap, holesPlayed, nextScroll, rankMoves } from '../src/lib/liveBoard'

const hitsOf = (total) => {
  // 18 holes summing to `total` (each 1..7), simple spread
  const h = Array(18).fill(1)
  let left = total - 18
  for (let i = 0; i < 18 && left > 0; i++) {
    const add = Math.min(6, left)
    h[i] += add
    left -= add
  }
  return h
}
let n = 0
const entry = (uid, total, status = 'confirmed', extra = {}) => ({
  id: `${uid}_${++n}`,
  uid,
  displayName: uid.toUpperCase(),
  hits: hitsOf(total),
  total,
  aces: hitsOf(total).filter((x) => x === 1).length,
  status,
  ...extra,
})
const T1 = { countedRounds: 1 }

describe('buildLiveBoard ranking', () => {
  it('ranks by total ascending and computes the gap to the leader', () => {
    const { rows } = buildLiveBoard([entry('a', 40), entry('b', 36), entry('c', 45)], T1)
    expect(rows.map((r) => [r.uid, r.rank, r.gap])).toEqual([
      ['b', 1, 0],
      ['a', 2, 4],
      ['c', 3, 9],
    ])
    expect(rows[0].leader).toBe(true)
  })

  it('ties share a rank and the next rank is skipped (1,1,3)', () => {
    const { rows } = buildLiveBoard(
      [entry('a', 40, 'confirmed', { hits: hitsOf(40) }), entry('b', 40), entry('c', 44)],
      T1,
    )
    const byUid = Object.fromEntries(rows.map((r) => [r.uid, r.rank]))
    // a and b only differ in aces / best round if hits differ; same hits => true tie
    expect(byUid.a).toBe(1)
    expect(byUid.b).toBe(1)
    expect(byUid.c).toBe(3)
    expect(rows.find((r) => r.uid === 'b').gap).toBe(0)
    expect(formatGap(rows.find((r) => r.uid === 'b'))).toBe('')
  })

  it('more aces break a tie on equal total', () => {
    const a = entry('a', 40, 'confirmed', { aces: 3 })
    const b = entry('b', 40, 'confirmed', { aces: 5 })
    const { rows } = buildLiveBoard([a, b], T1)
    expect(rows.map((r) => [r.uid, r.rank])).toEqual([['b', 1], ['a', 2]])
  })

  it('only confirmed entries count; pending/review/rejected never rank', () => {
    const { rows, unconfirmed } = buildLiveBoard(
      [
        entry('a', 50),
        entry('b', 30, 'pending_marker', { markerName: 'A', createdAt: { seconds: 100 } }),
        entry('c', 31, 'review', { createdAt: { seconds: 200 } }),
        entry('d', 32, 'rejected'),
      ],
      T1,
    )
    expect(rows.map((r) => r.uid)).toEqual(['a'])
    expect(unconfirmed.map((u) => u.uid)).toEqual(['c', 'b']) // newest first, rejected dropped
    expect(unconfirmed.find((u) => u.uid === 'c').total).toBeNull() // flagged total hidden
    expect(unconfirmed.find((u) => u.uid === 'b').total).toBe(30)
    expect(unconfirmed.find((u) => u.uid === 'b').markerName).toBe('A')
  })

  it('"beste N": best N confirmed rounds are summed; incomplete players rank after, no gap', () => {
    const t = { countedRounds: 2 }
    const { rows } = buildLiveBoard(
      [entry('a', 40), entry('a', 38), entry('a', 60), entry('b', 30), entry('c', 41), entry('c', 41)],
      t,
    )
    expect(rows.map((r) => [r.uid, r.rank, r.score])).toEqual([
      ['a', 1, 78],
      ['c', 2, 82],
      ['b', 3, 30], // only one round: ranked by average, after the complete players
    ])
    expect(rows[1].gap).toBe(4)
    expect(rows[2].gap).toBeNull()
    expect(formatGap(rows[2])).toBeNull()
  })

  it('"alle Runden": ranked by average with one decimal', () => {
    const { rows } = buildLiveBoard([entry('a', 40), entry('a', 43), entry('b', 41)], { countedRounds: 0 })
    expect(rows.map((r) => [r.uid, r.score])).toEqual([['b', 41], ['a', 41.5]])
    expect(formatGap(rows[1])).toBe('+0.5')
  })

  it('lists participants without a confirmed result as waiting', () => {
    const { rows, waiting } = buildLiveBoard([entry('a', 40)], T1, {
      participants: [{ uid: 'a', displayName: 'A' }, { uid: 'z', displayName: 'Zoe' }],
    })
    expect(rows).toHaveLength(1)
    expect(waiting).toEqual([{ uid: 'z', displayName: 'Zoe' }])
  })

  it('a participant whose only round is unconfirmed is not listed as waiting', () => {
    const { waiting, unconfirmed } = buildLiveBoard([entry('p', 40, 'pending_marker')], T1, {
      participants: [{ uid: 'p', displayName: 'P' }],
    })
    expect(unconfirmed).toHaveLength(1)
    expect(waiting).toEqual([])
  })

  it('handles empty input', () => {
    const b = buildLiveBoard([], T1)
    expect(b.rows).toEqual([])
    expect(b.unconfirmed).toEqual([])
    expect(b.leader).toBeNull()
  })

  it('net ranking uses the handicap', () => {
    const { rows } = buildLiveBoard(
      [entry('a', 40, 'confirmed', { handicap: 8 }), entry('b', 36, 'confirmed', { handicap: 0 })],
      T1,
      { rankBy: 'net' },
    )
    expect(rows.map((r) => [r.uid, r.score])).toEqual([['a', 32], ['b', 36]])
  })

  it('flags partial rounds with the number of holes played', () => {
    const hits = hitsOf(30)
    hits[16] = 0
    hits[17] = 0
    const { rows } = buildLiveBoard([entry('a', 28, 'confirmed', { hits })], T1)
    expect(rows[0].holes).toBe(16)
    expect(rows[0].partial).toBe(true)
    expect(holesPlayed({ hits: hitsOf(40) })).toBe(18)
    expect(holesPlayed({})).toBe(0)
  })
})

describe('rankMoves', () => {
  const r = (uid, rank) => ({ uid, rank })
  it('flags up / down / new, nothing on first render', () => {
    expect(rankMoves(null, [r('a', 1)])).toEqual({})
    expect(rankMoves([], [r('a', 1)])).toEqual({})
    expect(rankMoves([r('a', 1), r('b', 2)], [r('b', 1), r('a', 2), r('c', 3)])).toEqual({
      b: 'up',
      a: 'down',
      c: 'new',
    })
    expect(rankMoves([r('a', 1)], [r('a', 1)])).toEqual({})
  })
})

describe('nextScroll', () => {
  it('does nothing when everything fits', () => {
    expect(nextScroll({ top: 0, max: 0, dir: 1, wait: 0 }, 1, 100)).toEqual({ top: 0, dir: 1, wait: 100 })
  })
  it('scrolls down, pauses at the bottom, then returns up', () => {
    let s = { top: 0, max: 3, dir: 1, wait: 0 }
    s = { max: 3, ...nextScroll(s, 1, 2) }
    s = { max: 3, ...nextScroll(s, 1, 2) }
    expect(s.top).toBe(2)
    s = { max: 3, ...nextScroll(s, 1, 2) }
    expect(s).toEqual({ max: 3, top: 3, dir: -1, wait: 2 })
    s = { max: 3, ...nextScroll(s, 1, 2) }
    s = { max: 3, ...nextScroll(s, 1, 2) }
    expect(s.wait).toBe(0)
    s = { max: 3, ...nextScroll(s, 1, 2) }
    expect(s.top).toBe(2)
  })
})
