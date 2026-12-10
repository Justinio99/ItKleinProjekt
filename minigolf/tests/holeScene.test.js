import { HOLE_VIDEOS_BY_HOLE, videosFor } from '../src/data/holeVideos'
import { describe, expect, it } from 'vitest'
import scene1 from '../src/data/holeScenes/1.json'
import {
  bankAngles, buildTimeline, hasScene, holeOf, isValidScene, legsOnSurface, lineFromDoc, lineToDoc, loadLineLocal,
  filmedAt, filmedSeconds, loopSeconds, onSurface, pathLength, project, pathPoints, saveLineLocal, snapToBorder, stateAt, suggestBanks, withView,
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
  it('bahn 1 data is valid and has the plan proportions', () => {
    expect(isValidScene(scene1)).toBe(true)
    expect(hasScene(1)).toBe(true)
    expect(scene1.confidence).toBe('plan')
    const ys = scene1.surface.outline.map((p) => p[1])
    const xs = scene1.surface.outline.map((p) => p[0])
    const x0 = Math.min(...xs)
    // lane width = 100, circle diameter ≈ 1.9 lane widths, lane end -> hole ≈ 8 lane widths (traced plan)
    expect((Math.max(...ys) - Math.min(...ys)) / 100).toBeGreaterThan(1.85)
    expect((Math.max(...ys) - Math.min(...ys)) / 100).toBeLessThan(1.98)
    expect((scene1.hole.at[0] - x0) / 100).toBeGreaterThan(7.6)
    expect((scene1.hole.at[0] - x0) / 100).toBeLessThan(8.4)
    expect(scene1.hole.at[1]).toBeCloseTo(50, -1)
  })
  it('tee and hole of bahn 1 are on the surface; the example line stays inside', () => {
    expect(onSurface(scene1, scene1.line.tee)).toBe(true)
    expect(onSurface(scene1, holeOf(scene1))).toBe(true)
    expect(legsOnSurface(scene1)).toBe(true)
  })
  it('the bundled suggestion for bahn 1 is the direct line (nothing in the way)', () => {
    expect(scene1.line.banks).toEqual([])
    expect(scene1.line.example).toBe(true)
    expect(scene1.line.speed).toBeGreaterThanOrEqual(1)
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

describe('bahn 1 filmed shot + video view', () => {
  const scene = withView(scene1)
  it('has a camera homography that maps the hole back to its video pixel', () => {
    expect(isValidScene(scene1)).toBe(true)
    const [u, v] = project(scene1.camera.H, scene1.hole.at)
    // the video view was re-anchored onto the plan geometry: the plan hole still lands on the filmed hole
    expect(u).toBeCloseTo(612.8, 0)
    expect(v).toBeCloseTo(346.5, 0)
    expect(scene.viewVideo.width / scene.viewVideo.height).toBeGreaterThan(1.2)
  })
  it('filmed ball follows the tracked points with their real timing', () => {
    const f = scene1.filmed
    expect(filmedSeconds(scene1)).toBeGreaterThan(7)
    expect(filmedAt(scene1, -1).started).toBe(false)
    const mid = filmedAt(scene1, 3)
    expect(mid.pos[0]).toBeGreaterThan(f.points[0][0])
    expect(mid.solid.length).toBeGreaterThan(5)
    const end = filmedAt(scene1, 99)
    expect(end.done).toBe(true)
    expect(end.drop).toBe(1)
    expect(end.pos[0]).toBeCloseTo(scene1.hole.at[0], 0)
    expect(end.dashed.length).toBeGreaterThan(1) // extrapolated end is marked
  })
  it('the loop covers the whole filmed shot', () => {
    const tl = buildTimeline(scene1)
    expect(loopSeconds(scene1, tl)).toBeGreaterThan(tl.t0 + filmedSeconds(scene1))
  })
  it('filmed path passes beside the hole and stays on the surface', () => {
    const pts = scene1.filmed.points.filter((p) => p[2] <= scene1.filmed.extrapolatedFromMs)
    expect(pts.every((p) => onSurface(scene1, [p[0], p[1]]))).toBe(true)
    const near = Math.min(...pts.slice(0, 80).map((p) => Math.hypot(p[0] - scene1.hole.at[0], p[1] - scene1.hole.at[1])))
    expect(near).toBeGreaterThan(3)
    expect(near).toBeLessThan(15)
  })
})

describe('hole videos', () => {
  it('maps every hole 1-18 to a primary YouTube id with an aspect ratio', () => {
    for (let n = 1; n <= 18; n++) {
      const v = HOLE_VIDEOS_BY_HOLE[n]
      expect(v.id).toMatch(/^[\w-]{11}$/)
      expect(v.aspect).toBeGreaterThan(0.4)
      expect(videosFor(n)[0].id).toBe(v.id)
    }
    expect(videosFor(14)).toHaveLength(4)
    expect(videosFor(99)).toEqual([])
  })
})

describe('all hole scenes', () => {
  const files = import.meta.glob('../src/data/holeScenes/*.json', { eager: true })
  const scenes = Object.entries(files).map(([k, m]) => [Number(k.match(/(\d+)\.json$/)[1]), m.default || m])
  it('covers holes 1-18 with valid data', () => {
    expect(scenes.map(([n]) => n).sort((a, b) => a - b)).toEqual(Array.from({ length: 18 }, (_, i) => i + 1))
    for (const [n, s] of scenes) {
      expect(isValidScene(s), `scene ${n}`).toBe(true)
      expect(s.hole.at && onSurface(s, s.hole.at), `hole ${n} on surface`).toBe(true)
      expect(onSurface(s, s.line.tee), `tee ${n} on surface`).toBe(true)
      expect(['gut', 'grob', 'plan']).toContain(s.confidence)
      for (const b of s.line.banks) expect(snapToBorder(s, b).distance, `bank ${n}`).toBeLessThan(1)
    }
  })
})
