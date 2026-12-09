import { describe, expect, it } from 'vitest'
import scene1 from '../src/data/holeScenes/1.json'
import {
  bankAngles, buildTimeline, hasScene, holeOf, isValidScene, legsOnSurface, lineFromDoc, lineToDoc, loadLineLocal,
  onSurface, pathLength, pathPoints, saveLineLocal, snapToBorder, stateAt, suggestBanks, withView,
} from '../src/lib/holeScene'

const memory = () => {
  const m = new Map()
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }
}
// simple rectangular test scene 400 x 100 with the hole in the middle
const box = {
  schema: 2, hole: 1, title: 't',
  surface: { outline: [[0, 0], [400, 0], [400, 100], [0, 100]] },
  obstacles: [],
  hole: { at: [350, 50], r: 4 },
  line: { tee: [30, 20], banks: [], hole: [350, 50] },
}

describe('holeScene geometry', () => {
  it('bahn 1 data is valid and has the measured proportions', () => {
    expect(isValidScene(scene1)).toBe(true)
    expect(hasScene(1)).toBe(true)
    const ys = scene1.surface.outline.map((p) => p[1])
    const xs = scene1.surface.outline.map((p) => p[0])
    expect(Math.min(...xs)).toBe(0)
    // lane width = 100 (left edge), circle diameter ~ 2.05 lane widths
    const left = scene1.surface.outline.filter((p) => p[0] === 0).map((p) => p[1])
    expect(Math.max(...left) - Math.min(...left)).toBeCloseTo(100, 0)
    expect((Math.max(...ys) - Math.min(...ys)) / 100).toBeGreaterThan(1.95)
    expect((Math.max(...ys) - Math.min(...ys)) / 100).toBeLessThan(2.15)
  })
  it('tee and hole of bahn 1 are on the surface; the example line stays inside', () => {
    expect(onSurface(scene1, scene1.line.tee)).toBe(true)
    expect(onSurface(scene1, holeOf(scene1))).toBe(true)
    expect(legsOnSurface(scene1)).toBe(true)
  })
  it('the example bank sits on the border and obeys the reflection law', () => {
    const [bank] = scene1.line.banks
    const s = snapToBorder(scene1, bank)
    expect(s.distance).toBeLessThan(0.6)
    const [a] = bankAngles(scene1)
    expect(a.diff).toBeLessThan(1)
    expect(scene1.line.example).toBe(true)
  })
  it('snaps arbitrary points to the nearest border edge with an inward normal', () => {
    const s = snapToBorder(box, [200, 130])
    expect(s.point).toEqual([200, 100])
    expect(s.normal[1]).toBeCloseTo(-1) // points up, into the field
    expect(snapToBorder(box, [-50, 40]).point).toEqual([0, 40])
  })
  it('suggests mirror-method banks: both walls, equal angles', () => {
    const cands = suggestBanks(box)
    expect(cands.length).toBeGreaterThanOrEqual(2)
    for (const c of cands) {
      const line = { tee: box.line.tee, banks: [c.point], hole: box.line.hole }
      expect(bankAngles(box, line)[0].diff).toBeLessThan(0.5)
      expect(legsOnSurface(box, line)).toBe(true)
    }
    // path via the bank is longer than the direct shot
    expect(cands[0].path).toBeGreaterThan(Math.hypot(320, 30))
  })
  it('detects a leg that leaves the surface', () => {
    const l = { tee: [30, 20], banks: [[200, 160]], hole: [350, 50] }
    expect(legsOnSurface(box, l)).toBe(false)
  })
})

describe('holeScene timeline', () => {
  const line = { tee: [30, 20], banks: [[200, 100]], hole: [350, 50] }
  const tl = buildTimeline(box, line)
  it('path is tee -> banks -> hole', () => {
    expect(pathPoints(box, line)).toEqual([[30, 20], [200, 100], [350, 50]])
    expect(tl.len).toBeCloseTo(pathLength(pathPoints(box, line)))
  })
  it('walks idle -> roll (with a bank hit) -> drop -> hold', () => {
    expect(stateAt(box, 0.2, line, tl).phase).toBe('idle')
    const mid = stateAt(box, tl.hits[0].t + 0.1, line, tl)
    expect(mid.phase).toBe('roll')
    expect(mid.lastHit.index).toBe(0)
    expect(mid.ball.pos[0]).toBeCloseTo(200, 0) // paused on the bank point
    expect(mid.ball.pos[1]).toBeCloseTo(100, 0)
    expect(stateAt(box, tl.tRollEnd + 0.1, line, tl).phase).toBe('drop')
    const end = stateAt(box, tl.total - 0.1, line, tl)
    expect(end.phase).toBe('hold')
    expect(end.ball.alpha).toBe(0)
  })
  it('the ball moves monotonically along the path', () => {
    let prev = -1
    for (let t = 0; t < tl.tRollEnd; t += 0.1) {
      const p = stateAt(box, t, line, tl).progress
      expect(p).toBeGreaterThanOrEqual(prev - 1e-9)
      prev = p
    }
    expect(prev).toBeCloseTo(1, 1)
  })
  it('bahn 1 total animation is about 6-9 seconds', () => {
    const t1 = buildTimeline(scene1)
    expect(t1.total).toBeGreaterThan(5.5)
    expect(t1.total).toBeLessThan(9)
  })
})

describe('holeScene persistence', () => {
  it('round-trips through the Firestore document shape (no nested arrays)', () => {
    const doc = lineToDoc({ tee: [1, 2], banks: [[3, 4]], hole: [5, 6], example: true })
    expect(doc).toEqual({ tee: { x: 1, y: 2 }, banks: [{ x: 3, y: 4 }], example: true, hole: { x: 5, y: 6 } })
    expect(lineFromDoc(doc).banks).toEqual([[3, 4]])
  })
  it('stores an edited line locally and clears the example flag', () => {
    const st = memory()
    saveLineLocal(7, { tee: [1, 2], banks: [], hole: [5, 6], example: true }, st)
    expect(loadLineLocal(7, st).example).toBe(false)
    expect(loadLineLocal(8, st)).toBeNull()
  })
  it('withView grows the bounds to the container aspect', () => {
    const v = withView(scene1, 16 / 6).view
    expect(v.width / v.height).toBeCloseTo(16 / 6)
    expect(v.minX).toBeLessThan(0)
  })
})
