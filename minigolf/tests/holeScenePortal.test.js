import { describe, expect, it } from 'vitest'
import {
  bankAngles, borderEdges, buildTimeline, isUnder, isValidScene, legsOnSurface, liftAt, lineFromDoc, lineToDoc, loadScene, pathNodes, pathPoints, portalOf,
  segmentOnSurface, sharedLineError, solidObstacles, stateAt, suggestBanks, suggestBanksAfter, suggestBanksBetween, underLength,
} from '../src/lib/holeScene'
import { obstacleKinds } from '../src/components/holes/holeLegend'

// lane 0..800 x 0..100 with a tunnel block at x 300..360 and a stone at (600, 20)
const tunnel = {
  schema: 3, hole: 99, title: 't',
  surface: { outline: [[0, 0], [800, 0], [800, 100], [0, 100]] },
  obstacles: [
    { kind: 'tunnel', points: [[300, 0], [360, 0], [360, 100], [300, 100]] },
    { kind: 'stone', points: [[590, 10], [610, 10], [610, 30], [590, 30]] },
    { kind: 'rock', points: [[100, -60], [120, -60], [120, -40]], outside: true },
  ],
  features: [
    { kind: 'ramp', points: [[150, 0], [290, 0], [290, 100], [150, 100]], dir: [1, 0], height: 1 },
    { kind: 'steps', a: [500, 0], b: [500, 100], dir: [1, 0] },
  ],
  portals: [{ id: 'T', kind: 'tunnel', entry: [296, 50], exits: [[364, 50], [364, 80]] }],
  hole: { at: [750, 50], r: 5 },
  line: { tee: [40, 50], banks: [], portal: { id: 'T', exit: 0 }, banksAfter: [], hole: [750, 50] },
}

describe('portals (tunnel: ball disappears at the entry, comes out at the exit)', () => {
  it('builds the path tee -> entry ~> exit -> hole', () => {
    expect(isValidScene(tunnel)).toBe(true)
    const nodes = pathNodes(tunnel)
    expect(nodes.map((n) => n.type)).toEqual(['tee', 'entry', 'exit', 'hole'])
    expect(pathPoints(tunnel)).toEqual([[40, 50], [296, 50], [364, 50], [750, 50]])
  })
  it('chooses another exit and applies editor overrides', () => {
    expect(portalOf(tunnel, { ...tunnel.line, portal: { id: 'T', exit: 1 } }).exit).toEqual([364, 80])
    const po = portalOf(tunnel, { ...tunnel.line, portal: { id: 'T', exit: 0, entry: [295, 40], exitAt: [365, 30] } })
    expect(po.entry).toEqual([295, 40])
    expect(po.exit).toEqual([365, 30])
    expect(portalOf(tunnel, { ...tunnel.line, portal: { id: 'nope' } })).toBeNull()
  })
  it('the underground segment does not count as leaving the surface, the solid block does', () => {
    expect(legsOnSurface(tunnel)).toBe(true)
    // the same line WITHOUT the portal goes straight through the block -> invalid
    expect(legsOnSurface(tunnel, { tee: [40, 50], banks: [], hole: [750, 50] })).toBe(false)
    expect(segmentOnSurface(tunnel, [400, 20], [700, 20])).toBe(false) // the stone blocks it
    expect(segmentOnSurface(tunnel, [400, 70], [700, 70])).toBe(true)
  })
  it('outside obstacles are drawn only (no geometry)', () => {
    expect(solidObstacles(tunnel)).toHaveLength(2)
  })
  it('hides the ball underground and shows it again at the exit', () => {
    const tl = buildTimeline(tunnel)
    const [entry, exit] = tl.events
    expect(entry.type).toBe('entry')
    expect(exit.t).toBeGreaterThan(entry.t)
    const under = stateAt(tunnel, (entry.t + exit.t) / 2, tunnel.line, tl)
    expect(under.ball.underground).toBe(true)
    expect(under.ball.alpha).toBe(0)
    expect(under.parts.some((p) => p.under)).toBe(true)
    const after = stateAt(tunnel, exit.t + 0.3, tunnel.line, tl)
    expect(after.ball.alpha).toBe(1)
    expect(after.ball.pos[0]).toBeGreaterThan(364)
    expect(after.parts.map((p) => p.under)).toEqual([false, true, false])
    // the underground part is shortened in time
    expect(tl.len).toBeCloseTo(256 + underLength(68) + 386, 0)
  })
  it('suggests banks per part (tee -> entry, exit -> hole)', () => {
    // move the hole behind the stone: exit (364,50) -> (700,15) is blocked, a bank is needed
    const s = { ...tunnel, line: { ...tunnel.line, hole: [700, 15] }, hole: { at: [700, 15], r: 5 } }
    // first part: candidates lead to the portal ENTRY, not to the hole
    for (const c of suggestBanks(s)) expect(segmentOnSurface(s, s.line.tee, c.point) && segmentOnSurface(s, c.point, [296, 50])).toBe(true)
    expect(suggestBanks(s).every((c) => c.point[0] < 296)).toBe(true)
    const after = suggestBanksAfter(s)
    expect(after.length).toBeGreaterThan(0)
    const line = { ...s.line, banksAfter: [after[0].point] }
    expect(legsOnSurface(s, line)).toBe(true)
    const ang = bankAngles(s, line)
    expect(ang).toHaveLength(1)
    expect(ang[0].after).toBe(true)
    expect(ang[0].diff).toBeLessThan(0.5)
    expect(suggestBanksBetween(s, [400, 50], [700, 15]).length).toBeGreaterThan(0)
  })
})

describe('ramps lift the ball', () => {
  it('rises along the ramp direction, 0 outside', () => {
    expect(liftAt(tunnel, [100, 50])).toBe(0)
    expect(liftAt(tunnel, [160, 50])).toBeLessThan(liftAt(tunnel, [280, 50]))
    expect(liftAt(tunnel, [289, 50])).toBeCloseTo(1, 1)
  })
  it('jumps to the landing point when the ramp has one', () => {
    const s = { ...tunnel, features: [{ kind: 'ramp', points: [[150, 0], [290, 0], [290, 100], [150, 100]], dir: [1, 0], landing: [390, 50] }] }
    expect(liftAt(s, [340, 50])).toBeGreaterThan(0.5)
    expect(liftAt(s, [395, 50])).toBe(0)
    const tl = buildTimeline({ ...s, portals: [], line: { tee: [40, 50], banks: [], hole: [750, 50] } })
    expect(tl.events).toHaveLength(0)
  })
})

describe('shared line (holeLines/{n})', () => {
  it('round-trips portal choice, overrides and banks after the exit', () => {
    const line = { tee: [40, 50], banks: [[200, 0]], portal: { id: 'T', exit: 1, entry: [295, 50] }, banksAfter: [[500, 100]], hole: [750, 50] }
    const doc = lineToDoc(line)
    expect(JSON.stringify(doc)).not.toMatch(/\[\[/) // no nested arrays for Firestore
    const back = lineFromDoc(doc)
    expect(back.portal).toEqual({ id: 'T', exit: 1, entry: [295, 50] })
    expect(back.banksAfter).toEqual([[500, 100]])
    expect(sharedLineError(tunnel, doc)).toBe('')
  })
  it('rejects bad or oversized lines', () => {
    const base = lineToDoc(tunnel.line)
    expect(sharedLineError(tunnel, { ...base, tee: { x: NaN, y: 1 } })).not.toBe('')
    expect(sharedLineError(tunnel, { ...base, banks: Array.from({ length: 7 }, () => ({ x: 1, y: 0 })) })).toMatch(/Banden/)
    expect(sharedLineError(tunnel, { ...base, portal: { id: 'X', exit: 0 } })).toMatch(/Tunnel/)
    expect(sharedLineError(tunnel, { ...base, tee: { x: 330, y: 50 } })).toMatch(/Abschlag/) // inside the block
  })
  it('loadScene: local draft > shared line > bundled default', async () => {
    const shared = { tee: { x: -400, y: 6 }, banks: [], example: false }
    const s = await loadScene(1, undefined, { shared, ignoreLocal: true })
    expect(s.lineSource).toBe('shared')
    expect(s.line.tee).toEqual([-400, 6])
    const d = await loadScene(1, undefined, { ignoreLocal: true })
    expect(d.lineSource).toBe('default')
    const bad = await loadScene(1, undefined, { shared: { tee: { x: 99999, y: 0 }, banks: [] }, ignoreLocal: true })
    expect(bad.lineSource).toBe('default')
  })
})

describe('legend', () => {
  it('lists the kinds present in a scene', () => {
    expect(obstacleKinds(tunnel)).toEqual(['stone', 'rock', 'tunnel', 'portal', 'steps', 'ramp'])
  })
})

describe('course data: special elements', () => {
  const files = import.meta.glob('../src/data/holeScenes/*.json', { eager: true })
  const scenes = Object.fromEntries(Object.entries(files).map(([k, m]) => [Number(k.match(/(\d+)\.json$/)[1]), m.default || m]))
  it('every example line respects borders and solid obstacles (portal holes per part)', () => {
    for (const [n, s] of Object.entries(scenes)) {
      if (s.line.unsolved) continue // «Vorschlag nicht berechenbar» – admins set it in the editor
      expect(legsOnSurface(s), `bahn ${n}`).toBe(true)
    }
  })
  it('portal holes: entry and exits sit right at the surface', () => {
    for (const n of [3, 4, 5, 9, 13, 16]) {
      const s = scenes[n]
      expect(s.line.portal, `bahn ${n}`).toBeTruthy()
      const po = portalOf(s)
      expect(po, `bahn ${n}`).toBeTruthy()
      expect(pathNodes(s).map((x) => x.type)).toContain('exit')
    }
  })
  it('the obstacles of the plans are drawn', () => {
    const kinds = (n, k, solid = true) => scenes[n].obstacles.filter((o) => o.kind === k && !!o.outside !== solid)
    expect(kinds(2, 'block')).toHaveLength(4)
    expect(kinds(3, 'block')).toHaveLength(1)
    expect(kinds(5, 'rock')).toHaveLength(2)
    expect(kinds(6, 'tube')).toHaveLength(0) // the light-blue bar is a Wassergraben, not a tube
    expect(scenes[6].features.filter((f) => f.kind === 'water')).toHaveLength(1)
    expect(scenes[6].portals).toHaveLength(0)
    expect(kinds(7, 'wall', false)).toHaveLength(1)
    expect(kinds(8, 'block')).toHaveLength(2)
    expect(kinds(9, 'rock')).toHaveLength(0) // new plan 13.12.: corner block (main + small piece), no stones
    expect(kinds(9, 'block')).toHaveLength(2)
    const waves = scenes[10].features.filter((f) => f.kind === 'wave')
    expect(waves).toHaveLength(3) // Justin 16.12.2026: three waves
    for (let i = 1; i < waves.length; i++) expect(waves[i].height, 'lower towards the circle').toBeLessThan(waves[i - 1].height)
    const gug = scenes[8].features.find((f) => f.kind === 'hill')
    expect(gug.rInner).toBeGreaterThan(0)
    expect(gug.r).toBeGreaterThan(gug.rInner)
    expect(kinds(11, 'wall')).toHaveLength(0)
    expect(kinds(11, 'offlimits')).toHaveLength(1) // unplayable grey band, acts as bank
    expect(scenes[4].features.filter((f) => f.kind === 'ramp')).toHaveLength(1)
    expect(scenes[6].features.filter((f) => f.kind === 'ramp')).toHaveLength(1)
    expect(scenes[7].features.filter((f) => f.kind === 'zone')).toHaveLength(0)
    expect(scenes[7].features.filter((f) => f.kind === 'lawn')).toHaveLength(1) // Rasenfläche between tee and circle
    expect(scenes[14].features.filter((f) => f.kind === 'podest')).toHaveLength(1)
    expect(scenes[15].features.filter((f) => f.kind === 'groove' && f.through)).toHaveLength(2)
    expect(kinds(12, 'block')).toHaveLength(1)
    expect(kinds(12, 'rock')).toHaveLength(1)
    expect(kinds(13, 'rock')).toHaveLength(3)
    expect(kinds(14, 'rock')).toHaveLength(2)
    expect(kinds(15, 'wall')).toHaveLength(2)
    expect(kinds(17, 'block')).toHaveLength(2)
    expect(kinds(16, 'block')).toHaveLength(1) // one corner block, no stones in the corner
    expect(kinds(16, 'rock')).toHaveLength(0)
    expect(kinds(18, 'tube', false)).toHaveLength(0) // canal is the ramp now (part of the surface)
    expect(scenes[18].features.filter((f) => f.kind === 'ramp')).toHaveLength(1)
    expect(scenes[9].portals[0].kind).toBe('channel')
    expect(scenes[16].portals[0].kind).toBe('tunnel')
    for (const n of [5, 13]) expect(scenes[n].features.some((f) => f.kind === 'zone'), `bahn ${n}`).toBe(true)
  })
  it('bahn 7: tee -> gate -> circle inside boundary lines (out of bounds, not played off)', () => {
    const s = scenes[7]
    expect(s.teeShot).toBeUndefined()
    expect(s.surface.oob.length).toBe(3)
    expect(borderEdges(s).filter((e) => e.oob)).toHaveLength(3)
    expect(s.features.filter((f) => f.kind === 'gate')).toHaveLength(1)
    expect(s.line.banks).toEqual([])
    expect(legsOnSurface(s)).toBe(true)
    // the gate sits on the line tee -> hole, between the two boundary lines
    const g = s.features.find((f) => f.kind === 'gate')
    expect(s.line.tee[1]).toBeGreaterThan(g.a[1])
    expect(s.line.tee[1]).toBeLessThan(g.b[1])
  })
  it('bahn 5 / 13: the ball rides the Steilkurve (no bank reflections)', () => {
    for (const n of [5, 13]) {
      const s = scenes[n]
      const po = portalOf(s)
      expect(po.kind, `bahn ${n}`).toBe('ride')
      expect(po.via.length, `bahn ${n}`).toBeGreaterThan(1)
      expect(s.features.filter((f) => f.kind === 'zone').length, `bahn ${n}`).toBeGreaterThan(0)
      // after the tee the ball is played to the LEFT bank first (Justin, 2026-12-12), then into the Steilkurve
      expect(s.firstBank, `bahn ${n}`).toBeTruthy()
      expect(s.line.banks, `bahn ${n}`).toHaveLength(1)
      expect(Math.hypot(s.line.banks[0][0] - s.firstBank[0], s.line.banks[0][1] - s.firstBank[1]), `bahn ${n}`).toBeLessThan(15)
      expect(s.line.unsolved).toBeUndefined()
      expect(legsOnSurface(s), `bahn ${n}`).toBe(true)
      const types = pathNodes(s).map((x) => x.type)
      expect(types.filter((t) => t === 'curve').length).toBeGreaterThan(1)
      expect(isUnder(pathNodes(s), 2)).toBe(false)
    }
  })
  it('bahn 16: the corner block reaches the lane edges and the hole in it is a tunnel', () => {
    const s = scenes[16]
    const b = s.obstacles[0]
    const xs = b.points.map((q) => q[0])
    const ys = b.points.map((q) => q[1])
    expect(Math.min(...xs)).toBeCloseTo(518, 0) // left lane edge of the vertical lane
    expect(Math.max(...xs)).toBeGreaterThan(617) // right edge
    expect(Math.min(...ys)).toBeLessThan(45) // top edge of the horizontal lane
    expect(Math.max(...ys)).toBeGreaterThan(143) // bottom edge
    expect(s.portals[0].kind).toBe('tunnel')
    expect(s.line.portal.id).toBe(s.portals[0].id)
    expect(legsOnSurface(s)).toBe(true)
  })
  it('bahn 18: ramp from the lane to the concrete block, the hole sits in the block', () => {
    const s = scenes[18]
    const plate = s.features.find((f) => f.kind === 'plate')
    const xs = plate.points.map((q) => q[0])
    expect(s.hole.at[0]).toBeGreaterThan(Math.min(...xs))
    expect(s.hole.at[0]).toBeLessThan(Math.max(...xs))
    const ramp = s.features.find((f) => f.kind === 'ramp')
    // 15.12.: the lane is full width up to the two end blocks; the incline is behind the passage between them
    expect(Math.min(...ramp.points.map((q) => q[0]))).toBeGreaterThan(700)
    expect(s.obstacles.filter((o) => o.kind === 'block')).toHaveLength(2)
    expect(s.hole.at[0]).toBeGreaterThan(800)
    expect(legsOnSurface(s)).toBe(true)
    expect(s.line.speed).toBeGreaterThan(4) // much longer shot than before
  })
  it('every hole lists its uncertainties', () => {
    for (let n = 1; n <= 18; n++) expect(scenes[n].notes.length, `bahn ${n}`).toBeGreaterThan(0)
  })
})

describe('video fixes 15.12.2026 (Bahn 7, 9, 18)', () => {
  const files = import.meta.glob('../src/data/holeScenes/*.json', { eager: true })
  const scenes = Object.fromEntries(Object.entries(files).map(([k, m]) => [Number(k.match(/(\d+)\.json$/)[1]), m.default || m]))
  it('bahn 7: the lawn covers the whole area between tee and the circle', () => {
    const lawn = scenes[7].features.find((f) => f.kind === 'lawn')
    const xs = lawn.points.map((q) => q[0])
    expect(Math.min(...xs)).toBeLessThanOrEqual(40)
    expect(Math.max(...xs)).toBeGreaterThan(1090) // reaches the circle
    expect(Math.min(...lawn.points.map((q) => q[1]))).toBeLessThanOrEqual(0.5)
    expect(Math.max(...lawn.points.map((q) => q[1]))).toBeGreaterThanOrEqual(189)
  })
  it('bahn 9: the corner is drawn as the grey corner block with the hook channel (drawing 16.12.), turn > 90°, length and strength unchanged', () => {
    const s = scenes[9]
    const cubes = s.obstacles.flatMap((o) => o.cubes || [])
    expect(cubes).toHaveLength(0)
    expect(s.obstacles.map((o) => o.label)).toEqual(['Eckblock mit Hakenrinne', 'Eckblock (klein)'])
    // second lane goes down and to the left: direction change from the straight lane is about 111° (> 90°)
    const o = s.surface.outline
    const turn = 90 + (Math.atan2(o[1][0] - o[2][0], o[2][1] - o[1][1]) * 180) / Math.PI
    expect(turn).toBeGreaterThan(105)
    expect(turn).toBeLessThan(115)
    expect(s.portals[0].id).toBe('rinne')
    expect(s.line.portal).toEqual({ id: 'rinne', exit: 0 })
    expect(s.scale.totalLengthM).toBeCloseTo(9.75, 2)
    expect(s.line.speed).toBe(7)
    expect(legsOnSurface(s)).toBe(true)
  })
  it('bahn 18: full-width lane up to the end blocks, passage ~30 cm, hole behind the incline', () => {
    const s = scenes[18]
    const o = s.surface.outline
    // lane is full width (y 0..98) well beyond the old narrowing at x = 453
    expect(o.some((q) => Math.abs(q[0] - 790) < 0.1 && q[1] > 97)).toBe(true)
    const [top, bottom] = s.obstacles
    const gap = Math.min(...bottom.points.map((q) => q[1])) - Math.max(...top.points.map((q) => q[1]))
    const cm = gap * s.scale.unitM * 100
    expect(cm).toBeGreaterThan(25)
    expect(cm).toBeLessThan(35)
    expect(s.hole.at[0]).toBeGreaterThan(Math.max(...top.points.map((q) => q[0])))
    expect(legsOnSurface(s)).toBe(true)
  })
})

describe('drawings 16.12.2026 (Bahn 9, 10)', () => {
  const files = import.meta.glob('../src/data/holeScenes/*.json', { eager: true })
  const scenes = Object.fromEntries(Object.entries(files).map(([k, m]) => [Number(k.match(/(\d+)\.json$/)[1]), m.default || m]))
  it('bahn 10: three waves, the first highest, default line over the top bank at the first wave', () => {
    const s = scenes[10]
    const waves = s.features.filter((f) => f.kind === 'wave')
    expect(waves).toHaveLength(3)
    expect(waves[0].height).toBeGreaterThan(waves[1].height)
    expect(waves[1].height).toBeGreaterThan(waves[2].height)
    expect(s.line.banks).toHaveLength(1)
    const [bx, by] = s.line.banks[0]
    expect(by).toBeLessThan(5) // top bank
    expect(Math.abs(bx - waves[0].a[0])).toBeLessThan(30) // at the first wave
    expect(s.line.speed).toBeGreaterThanOrEqual(1)
    expect(s.line.speed).toBeLessThanOrEqual(10)
    expect(legsOnSurface(s)).toBe(true)
  })
})
