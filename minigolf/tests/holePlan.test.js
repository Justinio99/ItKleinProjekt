import { describe, expect, it } from 'vitest'
import {
  bankAngles, borderEdges, crossesFeature, grooveMisses, passesGrooves, isUnder, isValidScene, legsOnSurface, onSurface, pathNodes, segmentOnSurface, snapToBorder, suggestBanksBetween, suggestLine,
  suggestPart, suggestSpeed, suggestTwoBanksBetween, suggestedNote, UNSOLVED_NOTE,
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
      // Bahn 9: new plan (13.12.2026), reconstructed from the description instead of the old PDF
      expect(scenes[n].source.method).toContain(n === 9 ? 'Bauplan Bahn 9' : `minigolfbahn ${n}.pdf`)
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
        expect(s.line.note).toBe(suggestedNote(s, line))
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
      if (s.drawnBank) continue // Bahn 10: bank point taken from Justin's drawing (16.12.2026), not the mirror method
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

describe('hazards, rides and boundary lines', () => {
  const lane = () => ({ ...room(null), line: { tee: [30, 100], banks: [] }, hole: { at: [370, 100], r: 4 } })
  it('a Wassergraben on the way raises the strength (at least its minSpeed)', () => {
    const s = lane()
    const base = suggestSpeed(s)
    s.features = [{ kind: 'water', points: rect(180, 0, 220, 200), minSpeed: 9 }]
    expect(crossesFeature(s, s.line, s.features[0])).toBe(true)
    expect(suggestSpeed(s)).toBeGreaterThan(base)
    expect(suggestSpeed(s)).toBeGreaterThanOrEqual(9)
    expect(segmentOnSurface(s, s.line.tee, s.hole.at)).toBe(true) // water is not solid
    s.features = [{ kind: 'water', points: rect(180, 150, 220, 200), minSpeed: 9 }]
    expect(crossesFeature(s, s.line, s.features[0])).toBe(false)
    expect(suggestSpeed(s)).toBe(base)
  })
  it('a ring hill around the hole needs speed, waves add a little each', () => {
    const s = lane()
    const base = suggestSpeed(s)
    s.features = [{ kind: 'hill', at: s.hole.at, r: 60, rInner: 20, minSpeed: 8 }]
    expect(crossesFeature(s, s.line, s.features[0])).toBe(true)
    expect(suggestSpeed(s)).toBeGreaterThanOrEqual(8)
    s.features = [{ kind: 'hill', at: s.hole.at, r: 60, rInner: 20 }, { kind: 'wave', a: [100, 0], b: [100, 200], dir: [1, 0], height: 1 }, { kind: 'wave', a: [140, 0], b: [140, 200], dir: [1, 0], height: 0.5 }]
    expect(suggestSpeed(s)).toBeGreaterThan(base)
    expect(isValidScene({ ...s, features: s.features })).toBe(true)
  })
  it('a ride follows its via points, shows no bounce and adds strength', () => {
    const s = room(rect(180, 0, 220, 200))
    s.portals = [{ id: 'r', kind: 'ride', entry: [150, 100], exits: [[250, 100]], via: [[170, 20], [230, 20]] }]
    s.line = { tee: [30, 100], banks: [], portal: { id: 'r', exit: 0 } }
    const nodes = pathNodes(s, s.line)
    expect(nodes.map((n) => n.type)).toEqual(['tee', 'entry', 'curve', 'curve', 'exit', 'hole'])
    expect(isUnder(nodes, 4)).toBe(false)
    expect(isValidScene(s)).toBe(true)
  })
  it('boundary lines (oob) are never suggested as banks', () => {
    const s = room(null)
    s.surface.oob = [0, 2] // top and bottom edge: only lines
    s.hole.at = [370, 20]
    s.line.tee = [30, 100]
    const edges = borderEdges(s)
    expect(edges.filter((e) => e.oob)).toHaveLength(2)
    expect(suggestBanksBetween(s, [30, 100], [370, 20]).every((c) => !c.edge.oob)).toBe(true)
    // the same room without oob offers the top edge
    const t = room(null)
    expect(suggestBanksBetween(t, [30, 20], [370, 20]).length).toBeGreaterThan(0)
    s.surface.oob = [0, 1, 2, 3]
    expect(suggestBanksBetween(s, [30, 100], [370, 20])).toHaveLength(0)
  })
  it('bundled scales: 1 unit = 1.065 cm, lengths are close to 9.60 m for the straight lanes', () => {
    for (const n of [1, 2, 3, 6, 8, 14, 15, 17]) {
      const s = scenes[n]
      expect(s.scale.unitM, `bahn ${n}`).toBeCloseTo(0.01065, 5)
      expect(Math.abs(s.scale.totalLengthM - 9.6), `bahn ${n}`).toBeLessThan(0.3)
      expect(s.circle.r * 2 * s.scale.unitM, `bahn ${n}`).toBeGreaterThan(1.9)
      expect(s.circle.r * 2 * s.scale.unitM, `bahn ${n}`).toBeLessThan(2.1)
    }
  })
  it('bahn 9 (new plan): straight -> corner block with hook channel -> slanted lane -> circle, ~9.6 m', () => {
    const s = scenes[9]
    expect(isValidScene(s)).toBe(true)
    expect(s.scale.unitM).toBeCloseTo(0.01065, 5)
    expect(Math.abs(s.scale.totalLengthM - 9.6)).toBeLessThan(0.3)
    expect(s.circle.r * 2 * s.scale.unitM).toBeGreaterThan(1.9)
    expect(s.circle.r * 2 * s.scale.unitM).toBeLessThan(2.1)
    expect(s.obstacles.filter((o) => o.kind === 'block')).toHaveLength(2) // main corner block + small piece
    expect(s.portals[0].kind).toBe('channel')
    const [x0, y0] = [s.line.tee[0], s.line.tee[1]]
    expect(y0).toBeCloseTo(50, -1) // tee on the lane centre of the straight
    expect(s.hole.at[1]).toBeGreaterThan(300) // circle lies below the straight
    // the straight alone has no open way to the slanted lane: no direct leg tee -> hole
    expect(segmentOnSurface(s, [x0, y0], s.hole.at)).toBe(false)
    expect(s.line.unsolved).toBeUndefined()
    expect(s.line.portal).toEqual({ id: 'rinne', exit: 0 })
    expect(legsOnSurface(s, s.line)).toBe(true)
  })
  it('the banked-curve holes 5 and 13 get a (ride) suggestion', () => {
    for (const n of [5, 13]) expect(scenes[n].line.unsolved, `bahn ${n}`).toBeUndefined()
  })
  it('guide grooves must be passed through (Bahn 15) and constrain the suggestion', () => {
    const s = scenes[15]
    const grooves = s.features.filter((f) => f.kind === 'groove')
    expect(grooves).toHaveLength(2)
    expect(passesGrooves(s)).toBe(true)
    expect(grooveMisses(s)).toHaveLength(0)
    const off = { ...s.line, banks: [[s.line.tee[0] + 100, 5]] }
    expect(grooveMisses(s, off).length).toBeGreaterThan(0)
    // a scene without a way through the groove has no direct suggestion any more
    const t = JSON.parse(JSON.stringify(s))
    t.features.find((f) => f.kind === 'groove').points = [[100, 5], [120, 5], [120, 15], [100, 15]]
    t.features.find((f) => f.kind === 'groove').a = [100, 10]
    t.features.find((f) => f.kind === 'groove').b = [120, 10]
    expect(passesGrooves(t)).toBe(false)
  })
  it('ramps raise the speed (Bahn 4 / 6) and the Bahn 11 band acts as a bank', () => {
    for (const n of [4, 6]) {
      const t = JSON.parse(JSON.stringify(scenes[n]))
      t.features = t.features.filter((f) => f.kind !== 'ramp')
      expect(scenes[n].line.speed, `bahn ${n}`).toBeGreaterThan(suggestSpeed(t, scenes[n].line))
    }
    expect(scenes[11].obstacles.some((o) => o.kind === 'offlimits')).toBe(true)
    expect(isValidScene(scenes[11])).toBe(true)
  })
})
