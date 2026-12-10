import { describe, expect, it } from 'vitest'
import { ballAt, banksHit, cameraAt, holeAnimation, isValidLine, lineFromScene, project, toPath, travelled, worldMapper } from '../src/lib/holeLine'
import { buildTimeline, stateAt, suggestLine } from '../src/lib/holeScene'
import scene1 from '../src/data/holeScenes/1.json'
import bahn1 from '../public/hole-videos/bahn1-line.json'

const pts = [[0, 0, 0], [0.5, 0.5, 1000], [1, 1, 3000]]

describe('holeLine', () => {
  it('interpolates the ball along the timed points', () => {
    expect(ballAt(pts, -5)).toEqual([0, 0])
    expect(ballAt(pts, 500)).toEqual([0.25, 0.25])
    expect(ballAt(pts, 2000)).toEqual([0.75, 0.75])
    expect(ballAt(pts, 9999)).toEqual([1, 1])
  })
  it('draws only the part the ball has travelled', () => {
    expect(travelled(pts, -1)).toEqual([])
    expect(travelled(pts, 500)).toEqual([[0, 0], [0.25, 0.25]])
    expect(travelled(pts, 3000)).toEqual([[0, 0], [0.5, 0.5], [1, 1], [1, 1]])
  })
  it('projects through identity and a pure shift', () => {
    expect(project([1, 0, 0, 0, 1, 0, 0, 0], 0.3, 0.7)).toEqual([0.3, 0.7])
    const [x, y] = project([1, 0, 0.1, 0, 1, -0.2, 0, 0], 0.3, 0.7)
    expect(x).toBeCloseTo(0.4)
    expect(y).toBeCloseTo(0.5)
  })
  it('interpolates the camera between frames and clamps at the ends', () => {
    const cam = { fps: 10, homographies: [[1, 0, 0, 0, 1, 0, 0, 0], [1, 0, 1, 0, 1, 0, 0, 0]] }
    expect(cameraAt(cam, 0.05)[2]).toBeCloseTo(0.5)
    expect(cameraAt(cam, 5)[2]).toBe(1)
    expect(cameraAt(null, 1)).toEqual([1, 0, 0, 0, 1, 0, 0, 0])
  })
  it('shows banks once hit', () => {
    expect(banksHit([[0, 0, 100], [1, 1, 900], [0.5, 0.5]], 500)).toEqual([[0, 0, 100], [0.5, 0.5]])
  })
  it('builds an SVG path', () => {
    expect(toPath([[0, 0], [0.5, 1]], 100, 50)).toBe('M0.0 0.0 L50.0 50.0')
  })
  it('validates documents', () => {
    expect(isValidLine({ line: { points: pts } })).toBe(true)
    expect(isValidLine({ line: { points: [[0, 0, 0]] } })).toBe(false)
    expect(isValidLine({ line: { points: [[0, 0, 5], [1, 1, 1]] } })).toBe(false)
    expect(isValidLine({ line: { points: pts }, camera: { homographies: [[1, 2]] } })).toBe(false)
    expect(isValidLine(null)).toBe(false)
  })
  it('hole 1 prototype data is valid and covers the whole clip', () => {
    expect(isValidLine(bahn1)).toBe(true)
    expect(bahn1.camera.homographies.length).toBeGreaterThanOrEqual(Math.floor((bahn1.video.durationMs / 1000) * bahn1.video.fps))
    expect(holeAnimation(1).video).toMatch(/bahn1\.mp4$/)
    expect(holeAnimation(2)).toBeNull()
  })
})

describe('video overlay uses the scene line (one source for drawing and video)', () => {
  const world = worldMapper(scene1)
  const bank = { ...scene1, line: { tee: scene1.line.tee, banks: [[-248.1, 100]], speed: 4, example: false } }
  it('maps the plan hole onto the filmed hole of the clip', () => {
    const [x, y] = world(scene1.hole.at)
    expect(x).toBeCloseTo(0.957, 2)
    expect(y).toBeCloseTo(0.963, 2)
  })
  it('bundled line: direct, tee -> hole, inside the clip window, monotone times', () => {
    const d = lineFromScene(scene1, bahn1)
    expect(isValidLine(d)).toBe(true)
    const pts = d.line.points
    expect(d.line.banks).toEqual([])
    const [x0, y0] = world(scene1.line.tee)
    expect(pts[0][0]).toBeCloseTo(x0, 3)
    expect(pts[0][1]).toBeCloseTo(y0, 3)
    expect(pts[0][2]).toBe(bahn1.line.points[0][2])
    expect(pts[pts.length - 1][2]).toBe(bahn1.line.points[bahn1.line.points.length - 1][2])
    const [hx, hy] = world(scene1.hole.at)
    expect(pts[pts.length - 1][0]).toBeCloseTo(hx, 3)
    expect(pts[pts.length - 1][1]).toBeCloseTo(hy, 3)
    for (let i = 1; i < pts.length; i++) expect(pts[i][2]).toBeGreaterThanOrEqual(pts[i - 1][2])
  })
  it('a saved line with a bank gives the same bank, the same path and the same timing as the drawing', () => {
    const d = lineFromScene(bank, bahn1)
    expect(d.line.banks).toHaveLength(1)
    const [bx, by] = world([-248.1, 100])
    expect(d.line.banks[0][0]).toBeCloseTo(bx, 3)
    expect(d.line.banks[0][1]).toBeCloseTo(by, 3)
    // ball position in the overlay at clip time == drawing's ball at the matching scene time
    const tl = buildTimeline(bank, bank.line)
    const A = bahn1.line.points[0][2]
    const B = bahn1.line.points[bahn1.line.points.length - 1][2]
    for (const f of [0.2, 0.5, 0.8]) {
      const t = tl.t0 + f * (tl.tRollEnd - tl.t0)
      const [wx, wy] = world(stateAt(bank, t, bank.line, tl).ball.pos)
      const [ox, oy] = ballAt(d.line.points, A + f * (B - A))
      expect(ox).toBeCloseTo(wx, 2)
      expect(oy).toBeCloseTo(wy, 2)
    }
    // the bank is hit at the same relative time in both
    const hit = tl.hits[0].t
    expect(d.line.banks[0][2]).toBe(Math.round(A + ((hit - tl.t0) / (tl.tRollEnd - tl.t0)) * (B - A)))
  })
  it('falls back to the prototype data without camera or without a valid suggestion', () => {
    expect(lineFromScene({ ...scene1, camera: undefined }, bahn1)).toBe(bahn1)
    expect(lineFromScene({ ...scene1, line: { ...scene1.line, unsolved: true } }, bahn1)).toBe(bahn1)
    expect(lineFromScene(null, bahn1)).toBe(bahn1)
  })
  it('bundled Bahn 1 line equals the current suggestion (same as every other hole)', () => {
    const r = suggestLine(scene1, { tee: scene1.line.tee, banks: [] })
    expect(scene1.line.banks).toEqual(r.line.banks)
    expect(scene1.line.speed).toBe(r.speed)
    expect(scene1.line.example).toBe(true)
  })
})

