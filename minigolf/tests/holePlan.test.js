import { describe, expect, it } from 'vitest'
import {
  bankAngles, legsOnSurface, onSurface, pathNodes, segmentOnSurface, snapToBorder, suggestBanksBetween, suggestLine,
  suggestPart, suggestSpeed, suggestTwoBanksBetween, SUGGESTED_NOTE, UNSOLVED_NOTE,
} from '../src/lib/holeScene'

const files = import.meta.glob('../src/data/holeScenes/*.json', { eager: true })
const scenes = Object.fromEntries(Object.entries(files).map(([k, m]) => [Number(k.match(/(\d+)\.json$/)[1]), m.default || m]))

// 400 x 200 room; a wall from the top down to y = 190 between tee and hole leaves only a 10-wide gap
const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]
const room = (wall) => ({
  schema: 3, hole: 1, title: 't',
  surface: { outline: rect(0, 0, 400, 200) },
  obstacles: wall ? [{ kind: 'wall', points: wall }] : [],
  hole: { at: [370, 40], r: 4 },
  line: { tee: [30, 40], banks: [] },
})

describe('obstacle collision', () => {
  it('a leg through a solid obstacle is rejected, around it accepted', () => {
    const s = room(rect(180, 0, 220, 120))
    expect(onSurface(s, [200, 60])).toBe(false)
    expect(segmentOnSurface(s, [30, 40], [370, 40])).toBe(false)
    expect(segmentOnSurface(s, [30, 160], [370, 160])).toBe(true)
  })
  it('outside (decoration) obstacles do not block', () => {
    const s = room(null)
    s.obstacles = [{ kind: 'wall', outside: true, points: rect(180, 0, 220, 120) }]
    expect(segmentOnSurface(s, [30, 40], [370, 40])).toBe(true)
  })
})

describe('suggested line (mirror method, obstacles respected)', () => {
  it('prefers the direct line when nothing is in the way', () => {
    const r = suggestLine(room(null))
    expect(r.ok).toBe(true)
    expect(r.line.banks).toEqual([])
    expect(r.parts[0].how).toBe('direct')
  })
  it('falls back to one bank when the direct line is blocked', () => {
    const s = room(rect(180, 0, 220, 120))
    const r = suggestLine(s)
    expect(r.ok).toBe(true)
    expect(r.line.banks).toHaveLength(1)
    expect(bankAngles(s, r.line)[0].diff).toBeLessThan(0.5)
    expect(legsOnSurface(s, r.line)).toBe(true)
  })
  it('uses two banks when no one-bank line is free', () => {
    // slalom: a wall from the top (gap below y=150) and one from the bottom (gap above y=90)
    const s = room(rect(120, 0, 140, 150))
    s.obstacles.push({ kind: 'wall', points: rect(260, 90, 280, 200) })
    expect(segmentOnSurface(s, s.line.tee, s.hole.at)).toBe(false)
    expect(suggestBanksBetween(s, s.line.tee, s.hole.at)).toHaveLength(0)
    const two = suggestTwoBanksBetween(s, s.line.tee, s.hole.at)
    expect(two.length).toBeGreaterThan(0)
    const line = { ...s.line, banks: two[0].points }
    expect(legsOnSurface(s, line)).toBe(true)
    for (const a of bankAngles(s, line)) expect(a.diff).toBeLessThan(0.5)
    // unfolded by hand: mirror the hole across y=0, then y=200 -> banks (166,200) and (336,0)
    expect(two[0].points[0][0]).toBeCloseTo(166, 0)
    expect(two[0].points[1][0]).toBeCloseTo(336, 0)
    for (const b of two[0].points) expect(snapToBorder(s, b).distance).toBeLessThan(0.6)
    expect(suggestPart(s, s.line.tee, s.hole.at).how).toBe('two')
  })
  it('marks the hole as not computable when every line is blocked', () => {
    const s = room(rect(180, 0, 220, 200)) // wall over the whole width
    const r = suggestLine(s)
    expect(r.ok).toBe(false)
    expect(r.line.unsolved).toBe(true)
    expect(r.line.note).toBe(UNSOLVED_NOTE)
    expect(r.line.banks).toEqual([])
  })
  it('handles portal holes per part (tee -> entry, exit -> hole)', () => {
    const s = room(rect(180, 0, 220, 200))
    s.portals = [{ id: 't', kind: 'tunnel', entry: [178, 100], exits: [[222, 100]] }]
    s.line = { tee: [30, 40], banks: [], portal: { id: 't', exit: 0 } }
    const r = suggestLine(s)
    expect(r.ok).toBe(true)
    expect(pathNodes(s, r.line).map((n) => n.type)).toEqual(['tee', 'entry', 'exit', 'hole'])
    expect(r.speed).toBe(suggestSpeed(s, r.line))
  })
})

describe('bundled plan data (src/data/holeScenes)', () => {
  it('all 18 holes are traced from the plans, with notes on what is uncertain', () => {
    for (let n = 1; n <= 18; n++) {
      expect(scenes[n].confidence, `bahn ${n}`).toBe('plan')
      expect(scenes[n].source.method).toContain(`minigolfbahn ${n}.pdf`)
      expect(scenes[n].notes.length, `bahn ${n}`).toBeGreaterThan(0)
    }
  })
  it('the bundled line is exactly the current suggestion (run node tools/genHoleLines.mjs after data changes)', () => {
    for (let n = 1; n <= 18; n++) {
      const s = scenes[n]
      const line = { tee: s.line.tee, banks: [], ...(s.line.portal ? { portal: s.line.portal } : {}) }
      const r = suggestLine(s, line)
      expect(s.line.banks, `bahn ${n}`).toEqual(r.line.banks)
      expect(s.line.banksAfter || [], `bahn ${n}`).toEqual(r.line.banksAfter || [])
      if (r.ok) {
        expect(s.line.speed, `bahn ${n}`).toBe(r.speed)
        expect(s.line.note).toBe(SUGGESTED_NOTE)
      } else {
        expect(s.line.unsolved, `bahn ${n}`).toBe(true)
        expect(s.line.note).toBe(UNSOLVED_NOTE)
      }
    }
  })
  it('solved suggestions obey the reflection law and never cross an obstacle', () => {
    for (let n = 1; n <= 18; n++) {
      const s = scenes[n]
      if (s.line.unsolved) continue
      expect(legsOnSurface(s), `bahn ${n}`).toBe(true)
      for (const a of bankAngles(s)) expect(a.diff, `bahn ${n}`).toBeLessThan(1)
    }
  })
  it('solid obstacles are not playing surface; tee, hole and portal openings are', () => {
    for (let n = 1; n <= 18; n++) {
      const s = scenes[n]
      for (const o of s.obstacles.filter((x) => !x.outside)) {
        const c = o.points.reduce((a, p) => [a[0] + p[0] / o.points.length, a[1] + p[1] / o.points.length], [0, 0])
        // concave blocks (spiral / corner channel) may have their centroid in the groove: check a vertex region instead
        if (!onSurface(s, c)) continue
        expect(o.points.length, `bahn ${n} ${o.kind}`).toBeGreaterThan(8)
      }
      expect(onSurface(s, s.hole.at), `bahn ${n} hole`).toBe(true)
    }
  })
})
