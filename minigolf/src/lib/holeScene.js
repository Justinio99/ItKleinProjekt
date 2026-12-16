// Hole diagram ("Bahn-Diagramm"): data-driven top-down scene + bank-shot animation. Pure helpers,
// no Vue / DOM imports (except the optional localStorage override helpers at the bottom).
//
// Scene JSON  (src/data/holeScenes/<n>.json, schema 2 or 3) – coordinates in 1/100 lane widths, y down:
//   surface.outline  [[x,y],…]  closed ring = the playing surface; its edges are the BORDER (Bande)
//   surface.oob      [edgeIndex,…]  optional: border edges that are only boundary LINES (out of bounds, Bahn 7):
//                    the ball must not leave there, but it is not played off them (no bank suggestions)
//   obstacles        [{ kind, points:[[x,y],…], label?, outside? }]  SOLID obstacles inside the surface (bankable, the
//                    ball cannot pass): kind 'block' | 'stone' | 'wall' | 'planter' | 'tunnel' | 'post' | 'tube' | 'offlimits'
//                    ('offlimits' = unplayable area that acts as bank, Bahn 11)
//   placementLines   true on every plan hole: the thin inner lines of the plans are PLACEMENT lines (ball stopped behind the
//                    line may be placed at a right angle onto it); documentation only, no obstacle, no physics
//   features         [{ kind, … }]  NOT solid, drawn on the surface (schema 3):
//                      plate { points }            plate / marked square around the hole
//                      steps { a:[x,y], b:[x,y], dir:[dx,dy] }   step edge across the lane, dir = downhill
//                      slope { at, dir }           slope arrow (downhill)
//                      hill  { at, r }             wave / bump
//                      ramp  { points, dir, height?, landing?:[x,y] }   Schanze: ball rises along dir, may
//                                                  jump to `landing` (dashed arc)
//                      gate  { a, b }              gate (two posts), net { points }
//                      zone  { points, tone?, label? }  area marked in the plan (darker = inclined / lowered,
//                                                  tone 'green' = hill / green), drawn as a tinted fill
//                      wave  { a, b, dir, height?, label? }   hill across the lane (like a wave); `height` 0..1,
//                                                  e.g. lower and lower towards the circle (Bahn 10)
//                      hill  { at, r, rInner?, minSpeed?, label? }   with rInner: ring hill around the hole (Gugelhopf,
//                                                  Bahn 8): the ball needs `minSpeed` to get over it
//                      groove { points, a, b, through? }   guide groove: with `through` the ball MUST be played through it
//                                                  (a / b = centres of its short ends; suggestions are constrained to pass it)
//                      lawn  { points, label? }    Rasenfläche (drawn only, Bahn 7);  podest { points, label? }  raised platform (Bahn 14)
//                      water { points, minSpeed?, label? }   Wassergraben: NOT solid, the ball has to cross it with
//                                                  enough speed (Bahn 6)
//   portals          [{ id, kind:'tunnel'|'tube'|'pipe'|'channel'|'ride', entry:[x,y], exits:[[x,y],…], via?, label? }]
//                    ('ride' = the ball rides a banked curve (Steilkurve): it stays visible and follows the polyline
//                    `via` between entry and exit, no bank reflections)
//                    ('channel' = open curved channel the ball follows, e.g. the quarter-circle groove of Bahn 9/16)
//                    the ball disappears at `entry` and comes out at one of the `exits`
//   teeShot          { text, at?:[x,y], animate:false }  a first stage that is only DESCRIBED (e.g. Bahn 7:
//                    tee shot up to the circle); the animated line then starts at a typical lie (line.tee)
//   firstBank        [x,y]  optional: the first part of the suggestion is played over ONE bank on the border edge nearest to
//                    this point (e.g. «nach dem Abschlag an die linke Bande», Bahn 5 / 13); falls back to the normal suggestion
//                    when that bank is not possible
//   drawnBank        [x,y]  optional: the bundled default line uses ONE bank at this border point (snapped), taken from the
//                    plan drawing instead of the mirror method (Bahn 10: top bank at the first wave)
//   hole             { at:[x,y], r }
//   line             { tee:[x,y], banks:[[x,y],…], portal?:{ id, exit?, entry?, exitAt? }, banksAfter?,
//                      example?, note? }   <- editable part
//   confidence       'gut' | 'grob' | 'plan'  (optional; 'grob' = rough trace from video, 'plan' = traced from the
//                    construction plan, proportions measured, absolute scale assumed)
//   filmed           { label, points:[[x,y,tMs],…], extrapolatedFromMs?, dropAtMs?, outcome?, notes? }  (optional, schema 3)
//   camera           { H:[9 numbers], size:[w,h] }  homography units -> video image px (view «Wie im Video»)
//   context          { pavingMargin, landmarks:[{ kind:'lamp'|'tree', at:[x,y], r }] }  (decoration)
// The ball path is tee -> banks -> [portal entry ~> exit -> banksAfter] -> hole, straight segments only;
// the entry ~> exit segment runs underground (ball hidden, dashed connector).
// Bank points always sit ON a border edge (snapToBorder).

const EPS = 1e-9

export const DEFAULT_TIMING = { idle: 0.9, bankPause: 0.35, drop: 0.5, hold: 1.5 }

// ---- geometry --------------------------------------------------------------------------------

export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])

/** All closed rings whose edges act as border. */
export function rings(scene) {
  return [scene.surface.outline, ...solidObstacles(scene).map((o) => o.points)]
}

/** Border edges: [{ a, b, ring, index, len }] */
export function borderEdges(scene) {
  const out = []
  const oob = new Set(scene.surface.oob || [])
  rings(scene).forEach((pts, ring) => {
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i]
      const b = pts[(i + 1) % pts.length]
      out.push({ a, b, ring, index: i, len: dist(a, b), ...(ring === 0 && oob.has(i) ? { oob: true } : {}) })
    }
  })
  return out
}

/** Closest point on segment ab to p. */
export function closestOnSegment(a, b, p) {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const l2 = dx * dx + dy * dy
  const t = l2 < EPS ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2))
  return [a[0] + dx * t, a[1] + dy * t]
}

/**
 * Snaps p to the nearest border edge. Returns { point, edge, normal, distance } where `normal`
 * is the unit normal of that edge pointing INTO the playing surface (towards free space).
 */
export function snapToBorder(scene, p) {
  let best = null
  for (const e of borderEdges(scene)) {
    if (e.len < EPS) continue
    const q = closestOnSegment(e.a, e.b, p)
    const d = dist(q, p)
    if (!best || d < best.distance) best = { point: q, edge: e, distance: d }
  }
  if (!best) return null
  const e = best.edge
  let n = [-(e.b[1] - e.a[1]) / e.len, (e.b[0] - e.a[0]) / e.len]
  // probe a point slightly along n: if it is not on the playing surface flip the normal
  const probe = [best.point[0] + n[0] * 0.5, best.point[1] + n[1] * 0.5]
  if (!onSurface(scene, probe)) n = [-n[0], -n[1]]
  return { point: best.point.map((v) => Math.round(v * 10) / 10), edge: e, normal: n, distance: best.distance }
}

function inRing(pts, p) {
  let inside = false
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i]
    const [xj, yj] = pts[j]
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

/** True when p lies on the playing surface (inside the outline, outside every obstacle). */
export function onSurface(scene, p) {
  if (!inRing(scene.surface.outline, p)) return false
  return !solidObstacles(scene).some((o) => inRing(o.points, p))
}
/** Obstacles on the playing surface (solid, bankable). `outside: true` ones (rock garden, wall behind
 *  the bowl) are drawn but do not take part in the geometry. */
export const solidObstacles = (scene) => (scene.obstacles || []).filter((o) => !o.outside)

/** Hole position: the line may carry its own (edited) hole position, default = scene.hole.at. */
export const holeOf = (scene, line = scene.line) => (line && line.hole) || scene.hole.at

/** The portal the line uses (with editor overrides for entry / exit applied), or null. */
export function portalOf(scene, line = scene.line) {
  const lp = line && line.portal
  if (!lp) return null
  const p = (scene.portals || []).find((x) => x.id === lp.id)
  if (!p || !p.exits || !p.exits.length) return null
  const exitIndex = Math.min(Math.max(0, lp.exit || 0), p.exits.length - 1)
  return { ...p, entry: lp.entry || p.entry, exit: lp.exitAt || p.exits[exitIndex], exitIndex }
}

/** Path nodes: [{ p, type: 'tee'|'bank'|'entry'|'curve'|'exit'|'hole', after? }]  ('curve' = way point of a Steilkurven ride) */
export function pathNodes(scene, line = scene.line) {
  const nodes = [{ p: line.tee, type: 'tee' }]
  for (const b of line.banks || []) nodes.push({ p: b, type: 'bank' })
  const po = portalOf(scene, line)
  if (po) {
    nodes.push({ p: po.entry, type: 'entry' })
    if (po.kind === 'ride') for (const v of po.via || []) nodes.push({ p: v, type: 'curve' })
    nodes.push({ p: po.exit, type: 'exit' })
    for (const b of line.banksAfter || []) nodes.push({ p: b, type: 'bank', after: true })
  }
  nodes.push({ p: holeOf(scene, line), type: 'hole' })
  return nodes
}
/** True when the segment ending at node i runs underground (portal entry -> exit). */
export const isUnder = (nodes, i) => i > 0 && nodes[i - 1].type === 'entry' && nodes[i].type === 'exit'

/** Ball path points: tee, banks, [entry, exit, banksAfter], hole. */
export function pathPoints(scene, line = scene.line) {
  return pathNodes(scene, line).map((n) => n.p)
}

export function pathLength(pts) {
  let l = 0
  for (let i = 1; i < pts.length; i++) l += dist(pts[i - 1], pts[i])
  return l
}

/** Angle in degrees between the incoming and outgoing leg at a bank point (reflection law check). */
export function bankAngles(scene, line = scene.line) {
  const nodes = pathNodes(scene, line)
  const out = []
  nodes.forEach((nd, i) => {
    if (nd.type !== 'bank') return
    const bk = nd.p
    const prev = nodes[i - 1].p
    const next = nodes[i + 1].p
    const s = snapToBorder(scene, bk)
    const n = s.normal
    const din = unit([bk[0] - prev[0], bk[1] - prev[1]])
    const dout = unit([next[0] - bk[0], next[1] - bk[1]])
    // angle to the normal: incident uses -din (pointing back to the tee), reflected uses dout
    const ai = angleDeg(n, [-din[0], -din[1]])
    const ao = angleDeg(n, dout)
    out.push({ incidence: ai, reflection: ao, diff: Math.abs(ai - ao), after: !!nd.after })
  })
  return out
}
const unit = (v) => {
  const l = Math.hypot(v[0], v[1]) || 1
  return [v[0] / l, v[1] / l]
}
const angleDeg = (a, b) => (Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1]))) * 180) / Math.PI

/** Do all legs stay on the playing surface? (sampled; tolerance for points on the border) */
export function legsOnSurface(scene, line = scene.line) {
  const nodes = pathNodes(scene, line)
  for (let i = 1; i < nodes.length; i++) {
    if (isUnder(nodes, i)) continue // underground: the tunnel / pipe connects entry and exit
    if (!segmentOnSurface(scene, nodes[i - 1].p, nodes[i].p)) return false
  }
  return true
}
/** A straight leg a -> b stays on the surface and does not cross a solid obstacle (sampled). */
export function segmentOnSurface(scene, a, b) {
  const n = Math.max(8, Math.ceil(dist(a, b) / 6))
  for (let k = 1; k < n; k++) {
    const t = k / n
    const p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
    if (!onSurface(scene, p) && !nearBorder(scene, p, 1.5)) return false
  }
  return true
}
function nearBorder(scene, p, tol) {
  return borderEdges(scene).some((e) => dist(closestOnSegment(e.a, e.b, p), p) <= tol)
}

/**
 * Bank suggestions by the mirror method: for each border edge, mirror the hole across the edge's
 * line; the tee->mirror line gives the contact point. Only valid candidates (contact point on the
 * edge, both legs on the surface) are returned, shortest total path first, distinct locations only.
 */
export function suggestBanks(scene, line = scene.line, minEdge = 20) {
  const po = portalOf(scene, line)
  return suggestBanksBetween(scene, line.tee, po ? po.entry : holeOf(scene, line), minEdge)
}
/** Portal holes: bank suggestions for the second part (portal exit -> hole). */
export function suggestBanksAfter(scene, line = scene.line, minEdge = 20) {
  const po = portalOf(scene, line)
  return po ? suggestBanksBetween(scene, po.exit, holeOf(scene, line), minEdge) : []
}
/** Mirror image of p across the (infinite) line of edge e. */
function mirrorAcross(e, p) {
  const d = [(e.b[0] - e.a[0]) / e.len, (e.b[1] - e.a[1]) / e.len]
  const rel = [p[0] - e.a[0], p[1] - e.a[1]]
  const along = rel[0] * d[0] + rel[1] * d[1]
  const foot = [e.a[0] + d[0] * along, e.a[1] + d[1] * along]
  return [2 * foot[0] - p[0], 2 * foot[1] - p[1]]
}
/** Where the straight line from -> to crosses edge e (strictly between from and to, on the edge), or null. */
function hitEdge(from, to, e) {
  const d = [(e.b[0] - e.a[0]) / e.len, (e.b[1] - e.a[1]) / e.len]
  const r = [to[0] - from[0], to[1] - from[1]]
  const den = r[0] * d[1] - r[1] * d[0]
  if (Math.abs(den) < EPS) return null
  const w = [e.a[0] - from[0], e.a[1] - from[1]]
  const t = (w[0] * d[1] - w[1] * d[0]) / den
  const u = (w[0] * r[1] - w[1] * r[0]) / den
  if (t <= 0.02 || t >= 0.98 || u < 0 || u > e.len) return null
  return [from[0] + r[0] * t, from[1] + r[1] * t].map((v) => Math.round(v * 10) / 10)
}

/** Mirror-method suggestions for one straight part a -> b (a = tee / portal exit, b = portal entry / hole). */
export function suggestBanksBetween(scene, tee, hole, minEdge = 20) {
  const found = []
  for (const e of borderEdges(scene)) {
    if (e.len < minEdge || e.oob) continue
    const p = hitEdge(tee, mirrorAcross(e, hole), e)
    if (!p) continue
    const cand = { point: p, path: dist(tee, p) + dist(p, hole), edge: e }
    if (!segmentOnSurface(scene, tee, cand.point) || !segmentOnSurface(scene, cand.point, hole)) continue
    if (found.some((f) => dist(f.point, cand.point) < 40)) continue
    found.push(cand)
  }
  return found.sort((a, b) => a.path - b.path)
}

/**
 * Two-bank mirror method for a -> b: mirror b across edge 2, that image across edge 1; the line from a to
 * the double image gives bank 1, the line from bank 1 to the single image gives bank 2. Only candidates
 * whose three legs stay on the surface (no obstacle in the way) are returned, shortest first.
 */
export function suggestTwoBanksBetween(scene, a, b, minEdge = 20, limit = 8) {
  const edges = borderEdges(scene).filter((e) => e.len >= minEdge && !e.oob)
  const found = []
  for (const e2 of edges) {
    const b2 = mirrorAcross(e2, b)
    for (const e1 of edges) {
      if (e1 === e2) continue
      const p1 = hitEdge(a, mirrorAcross(e1, b2), e1)
      if (!p1) continue
      const p2 = hitEdge(p1, b2, e2)
      if (!p2) continue
      const path = dist(a, p1) + dist(p1, p2) + dist(p2, b)
      if (found.some((f) => dist(f.points[0], p1) < 30 && dist(f.points[1], p2) < 30)) continue
      if (!segmentOnSurface(scene, a, p1) || !segmentOnSurface(scene, p1, p2) || !segmentOnSurface(scene, p2, b)) continue
      found.push({ points: [p1, p2], path })
    }
  }
  return found.sort((x, y) => x.path - y.path).slice(0, limit)
}

export const UNSOLVED_NOTE = 'Vorschlag nicht berechenbar – bitte im Editor setzen'
export const SUGGESTED_NOTE = 'Vorschlag (Spiegelmethode) – bitte im Editor prüfen'
export const RIDE_NOTE = 'Vorschlag (Fahrt durch die Steilkurve) – bitte im Editor prüfen'
/** Note for a suggested line: the Steilkurven ride has its own wording. */
export const DRAWN_NOTE = 'Vorschlag nach Zeichnung (Bande an der ersten Welle) – bitte im Editor prüfen'
export const suggestedNote = (scene, line) => (scene.drawnBank && !portalOf(scene, line) ? DRAWN_NOTE : portalOf(scene, line)?.kind === 'ride' ? RIDE_NOTE : SUGGESTED_NOTE)

/**
 * Guide grooves (feature kind 'groove' with `through`, e.g. Bahn 15): the ball has to be played through them. A line passes a
 * groove when its rolling path has a point inside the groove near BOTH ends (a / b are the centres of the short ends).
 */
export const grooveFeatures = (scene) => (scene.features || []).filter((f) => f.kind === 'groove' && f.through && f.points && f.a && f.b)
export function grooveMisses(scene, line = scene.line) {
  const grooves = grooveFeatures(scene)
  if (!grooves.length) return []
  const pts = samplesOf(rollingLegs(scene, line), 2)
  return grooves.filter((g) => {
    const len = dist(g.a, g.b)
    const along = (p) => ((p[0] - g.a[0]) * (g.b[0] - g.a[0]) + (p[1] - g.a[1]) * (g.b[1] - g.a[1])) / (len * len || 1)
    const inside = pts.filter((p) => inRing(g.points, p)).map(along)
    return !(inside.some((u) => u <= 0.2) && inside.some((u) => u >= 0.8))
  })
}
export const passesGrooves = (scene, line = scene.line) => grooveMisses(scene, line).length === 0

/**
 * One-bank candidate a -> bank -> b with the bank on the border near `near` (null when not possible). The plan outlines are
 * hand-traced and wobbly (many tiny edges), so the mirror is taken across the LOCAL border direction: the edges within
 * 40 units of `near`, each extended a bit; the bank point is then snapped onto the real border.
 */
export function bankOnEdgeNear(scene, a, b, near) {
  let best = null
  for (const e of borderEdges(scene)) {
    if (e.oob || dist(closestOnSegment(e.a, e.b, near), near) > 40) continue
    const d = [(e.b[0] - e.a[0]) / (e.len || 1), (e.b[1] - e.a[1]) / (e.len || 1)]
    const ext = { ...e, a: [e.a[0] - d[0] * 30, e.a[1] - d[1] * 30], b: [e.b[0] + d[0] * 30, e.b[1] + d[1] * 30], len: e.len + 60 }
    const p = hitEdge(a, mirrorAcross(ext, b), ext)
    if (!p) continue
    const q = snapToBorder(scene, p)
    if (!q || q.distance > 12 || q.edge.ring !== e.ring || q.edge.index !== e.index) continue
    const pt = q.point.map((v) => Math.round(v * 10) / 10)
    if (!segmentOnSurface(scene, a, pt) || !segmentOnSurface(scene, pt, b)) continue
    const path = dist(a, pt) + dist(pt, b)
    if (!best || dist(pt, near) < dist(best.point, near)) best = { point: pt, path, edge: e }
  }
  return best
}

/**
 * Best line for one straight part a -> b, respecting obstacles: direct if free, else one bank (mirror
 * method), else two banks. `ok(banks)` can reject candidates (guide grooves). Returns { banks, how: 'direct'|'one'|'two', path } or
 * null (no valid line).
 */
export function suggestPart(scene, a, b, minEdge = 20, ok = () => true, firstBank = null) {
  if (firstBank) {
    const c = bankOnEdgeNear(scene, a, b, firstBank)
    if (c && ok([c.point])) return { banks: [c.point], how: 'one', path: c.path }
  }
  if (segmentOnSurface(scene, a, b) && ok([])) return { banks: [], how: 'direct', path: dist(a, b) }
  for (const c of suggestBanksBetween(scene, a, b, minEdge)) if (ok([c.point])) return { banks: [c.point], how: 'one', path: c.path }
  for (const c of suggestTwoBanksBetween(scene, a, b, minEdge, 8)) if (ok(c.points)) return { banks: c.points, how: 'two', path: c.path }
  // curved borders consist of short edges: retry with them before giving up
  if (minEdge > 5) {
    const fine = suggestPart(scene, a, b, 5, ok)
    if (fine) return fine
  }
  return null
}

/**
 * Suggested ideal line for the whole hole (tee -> [portal] -> hole) with the recommended strength.
 * { ok, line, speed, parts }: when a part has no valid line, ok = false and the line carries
 * `unsolved: true` with UNSOLVED_NOTE (no banks).
 */
export function suggestLine(scene, line = scene.line, minEdge = 20) {
  const po = portalOf(scene, line)
  const hole = holeOf(scene, line)
  // guide grooves constrain the line of holes without a portal (the whole line must pass them)
  const ok = !po && grooveFeatures(scene).length ? (banks) => passesGrooves(scene, { tee: line.tee, banks, hole }) : undefined
  // drawnBank: the default line follows a bank point from the plan / drawing (Bahn 10, Justin 16.12.2026:
  // top bank at the first wave), even when that is not the mirror-method point
  if (scene.drawnBank && !po) {
    const q = snapToBorder(scene, scene.drawnBank)
    if (q && segmentOnSurface(scene, line.tee, q.point) && segmentOnSurface(scene, q.point, hole)) {
      const l = { ...line, banks: [q.point] }
      delete l.unsolved
      return { ok: true, line: l, speed: suggestSpeed(scene, l), parts: [{ banks: l.banks, how: 'one' }] }
    }
  }
  const first = suggestPart(scene, line.tee, po ? po.entry : hole, minEdge, ok, scene.firstBank || null)
  const second = po ? suggestPart(scene, po.exit, hole, minEdge) : null
  const base = { ...line, banks: [], ...(po ? { banksAfter: [] } : {}) }
  delete base.unsolved
  if (!first || (po && !second)) {
    return { ok: false, line: { ...base, unsolved: true, note: UNSOLVED_NOTE }, speed: null, parts: [first, second] }
  }
  const l = { ...base, banks: first.banks, ...(po ? { banksAfter: second.banks } : {}) }
  return { ok: true, line: l, speed: suggestSpeed(scene, l), parts: po ? [first, second] : [first] }
}

// ---- timeline & state --------------------------------------------------------------------------

/** Roll time for a path of length `len` (units): longer paths roll longer, within sane bounds. */
export function rollSeconds(len) {
  return Math.max(2.4, Math.min(5.5, 1.9 + len / 420))
}
/** Position along the path (0..1 of the length) after u (0..1) of the roll time: friction, ends at rest. */
export const rollEase = (u) => 1 - Math.pow(1 - Math.min(1, Math.max(0, u)), 1.6)

/** Effective (time) length of an underground segment: the ball is hidden, a short pause. */
export const underLength = (real) => 30 + real * 0.25

export function buildTimeline(scene, line = scene.line, timing = DEFAULT_TIMING) {
  const nodes = pathNodes(scene, line)
  const pts = nodes.map((n) => n.p)
  // cumulative distances use the EFFECTIVE length (underground segments are shortened)
  const cum = [0]
  for (let i = 1; i < pts.length; i++) {
    const d = dist(pts[i - 1], pts[i])
    cum.push(cum[i - 1] + (isUnder(nodes, i) ? underLength(d) : d))
  }
  const len = cum[cum.length - 1]
  const roll = rollSeconds(len)
  const t0 = timing.idle
  // time at which the ball has covered distance s (inverse of rollEase)
  const timeAt = (s) => roll * (1 - Math.pow(1 - Math.min(1, s / (len || 1)), 1 / 1.6))
  const hits = []
  const events = [] // portal entry / exit
  let nb = 0
  nodes.forEach((nd, k) => {
    if (nd.type === 'bank') {
      hits.push({ index: nb, s: cum[k], t: t0 + timeAt(cum[k]) + timing.bankPause * nb, point: pts[k], node: k, after: !!nd.after })
      nb++
    } else if (nd.type === 'entry' || nd.type === 'exit') {
      events.push({ type: nd.type, s: cum[k], t: t0 + timeAt(cum[k]) + timing.bankPause * nb, point: pts[k], node: k })
    }
  })
  const tRollEnd = t0 + roll + timing.bankPause * nb
  return {
    nodes, pts, len, roll, cum, hits, events, t0, tRollEnd,
    tDropEnd: tRollEnd + timing.drop,
    total: tRollEnd + timing.drop + timing.hold,
    timing,
  }
}

function pointAtDistance(pts, cum, s) {
  const last = pts.length - 1
  if (s <= 0) return [pts[0][0], pts[0][1], 0]
  if (s >= cum[last]) return [pts[last][0], pts[last][1], last - 1]
  let i = 1
  while (cum[i] < s) i++
  const f = (s - cum[i - 1]) / (cum[i] - cum[i - 1] || 1)
  return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * f, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * f, i - 1, f]
}

/**
 * Height of the ball above the surface at p (0 = rolling): ramps lift it along their direction,
 * a ramp with `landing` gives a parabolic jump from the ramp end to the landing point, hills a bump.
 * Used for the ball size + shadow offset only (top view).
 */
export function liftAt(scene, p) {
  let h = 0
  for (const f of scene.features || []) {
    if (f.kind === 'ramp' && f.points && f.dir) {
      const d = unit(f.dir)
      const pr = f.points.map((q) => q[0] * d[0] + q[1] * d[1])
      const lo = Math.min(...pr)
      const hi = Math.max(...pr)
      const v = p[0] * d[0] + p[1] * d[1]
      const top = f.height ?? 1
      if (inRing(f.points, p)) h = Math.max(h, (top * (v - lo)) / (hi - lo || 1))
      else if (f.landing && v > hi) {
        const L = f.landing[0] * d[0] + f.landing[1] * d[1] - hi
        // lateral: within the ramp's band
        const n = [-d[1], d[0]]
        const lat = f.points.map((q) => q[0] * n[0] + q[1] * n[1])
        const w = p[0] * n[0] + p[1] * n[1]
        const ln = f.landing[0] * n[0] + f.landing[1] * n[1]
        const u = (v - hi) / (L || 1)
        if (L > 0 && u <= 1 && w >= Math.min(...lat, ln) - 10 && w <= Math.max(...lat, ln) + 10) h = Math.max(h, top * (1 - u * u) + 0.6 * Math.sin(Math.PI * u))
      }
    } else if (f.kind === 'hill' && f.at && f.r) {
      const dd = dist(p, f.at)
      if (f.rInner) {
        if (dd < f.r && dd > f.rInner) h = Math.max(h, 0.4 * Math.sin(((dd - f.rInner) / (f.r - f.rInner)) * Math.PI))
      } else if (dd < f.r) h = Math.max(h, 0.35 * Math.cos((dd / f.r) * (Math.PI / 2)))
    }
  }
  return h
}

/**
 * Everything the renderer needs at time t (seconds): ball position, travelled polyline (split into
 * rolling and underground parts), which bank has just been hit (and how long ago), hole drop, ...
 */
export function stateAt(scene, t, line = scene.line, timeline = buildTimeline(scene, line)) {
  const tl = timeline
  const { nodes, pts, cum, len, roll, hits, timing } = tl
  // distance covered: time minus bank pauses already spent
  let tt = t - tl.t0
  for (const h of hits) {
    if (t >= h.t + timing.bankPause) tt -= timing.bankPause
    else if (t > h.t) tt -= t - h.t
  }
  const u = Math.min(1, Math.max(0, tt / roll))
  const s = rollEase(u) * len
  const [bx, by, seg] = pointAtDistance(pts, cum, s)
  const travelled = []
  for (let i = 0; i <= seg; i++) travelled.push(pts[i])
  travelled.push([bx, by])
  // parts: consecutive rolling segments in one polyline, underground segments separate
  const parts = []
  for (let i = 1; i < travelled.length; i++) {
    const under = isUnder(nodes, Math.min(i, nodes.length - 1))
    const lastPart = parts[parts.length - 1]
    if (lastPart && lastPart.under === under) lastPart.pts.push(travelled[i])
    else parts.push({ under, pts: [travelled[i - 1], travelled[i]] })
  }
  const underground = s > 0 && s < len && isUnder(nodes, seg + 1)
  const hole = holeOf(scene, line)
  const lift = underground ? 0 : liftAt(scene, [bx, by])
  let ball = { pos: [bx, by], scale: 1 + 0.35 * lift, alpha: underground ? 0 : 1, lift, underground }
  let phase = 'idle'
  if (t >= tl.t0) phase = 'roll'
  if (t >= tl.tRollEnd) phase = 'drop'
  if (t >= tl.tDropEnd) phase = 'hold'
  let drop = 0
  if (phase === 'drop' || phase === 'hold') {
    drop = Math.min(1, (t - tl.tRollEnd) / (timing.drop * 0.7))
    ball = { pos: hole.slice(), scale: 1 - 0.85 * drop, alpha: 1 - drop, lift: 0, underground: false }
  }
  const bankState = hits.map((h) => ({
    index: h.index,
    point: h.point,
    hit: t >= h.t,
    age: t >= h.t ? t - h.t : -1, // seconds since the impact
  }))
  const portalState = tl.events.map((e) => ({ type: e.type, point: e.point, age: t >= e.t ? t - e.t : -1 }))
  const lastHit = [...bankState].reverse().find((b) => b.hit) || null
  return {
    phase, t, ball, travelled, parts, bankState, portalState, lastHit, drop,
    holeFlash: phase === 'hold' || phase === 'drop' ? Math.max(0, 1 - (t - tl.tRollEnd) / 1.2) : 0,
    teePulse: phase === 'idle' ? 1 : 0,
    progress: len ? s / len : 0,
  }
}

/** Camera (centre + zoom) following the ball; zoom 1 = whole diagram. Pure target, smoothing is the caller's job. */
export function cameraTarget(scene, st, follow) {
  const b = scene.view
  if (!follow) return { cx: (b.minX + b.maxX) / 2, cy: (b.minY + b.maxY) / 2, zoom: 1 }
  return { cx: st.ball.pos[0], cy: st.ball.pos[1], zoom: 2.4 }
}

// ---- view box ----------------------------------------------------------------------------------

/** Projects a point with a row-major 3x3 homography H (units -> video image px). */
export function project(H, p) {
  const w = H[6] * p[0] + H[7] * p[1] + H[8]
  return [(H[0] * p[0] + H[1] * p[1] + H[2]) / w, (H[3] * p[0] + H[4] * p[1] + H[5]) / w]
}

function growTo(minX, minY, maxX, maxY, aspect) {
  let w = maxX - minX
  let h = maxY - minY
  // grow to the container aspect (extra room = lawn / paving context), centred
  if (w / h > aspect) {
    const nh = w / aspect
    minY -= (nh - h) / 2; maxY += (nh - h) / 2; h = nh
  } else {
    const nw = h * aspect
    minX -= (nw - w) / 2; maxX += (nw - w) / 2; w = nw
  }
  return { minX, minY, maxX, maxY, width: w, height: h, aspect }
}

function boundsOf(pts) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
  for (const [x, y] of pts) {
    minX = Math.min(minX, x); maxX = Math.max(maxX, x)
    minY = Math.min(minY, y); maxY = Math.max(maxY, y)
  }
  return { minX, minY, maxX, maxY }
}

/**
 * Adds `scene.view` (top-down bounds incl. margin, aspect) and, when the scene has a camera,
 * `scene.viewVideo` (bounds of the outline projected into the video image, own aspect).
 */
export function withView(scene, aspect = 16 / 6) {
  const b = boundsOf([...scene.surface.outline, ...(scene.teeShot?.at ? [scene.teeShot.at] : [])])
  const m = 70
  const view = growTo(b.minX - m, b.minY - m, b.maxX + m, b.maxY + m, aspect)
  const out = { ...scene, view }
  if (scene.camera && scene.camera.H) {
    const v = boundsOf(scene.surface.outline.map((p) => project(scene.camera.H, p)))
    const mv = 34
    out.viewVideo = growTo(v.minX - mv, v.minY - mv, v.maxX + mv, v.maxY + mv, Math.min(3, Math.max(1.2, (v.maxX - v.minX + 2 * mv) / (v.maxY - v.minY + 2 * mv))))
  }
  return out
}

// ---- filmed shot (real tracked ball path) ------------------------------------------------------------

/** Duration of the filmed shot in seconds (0 when the scene has none). */
export const filmedSeconds = (scene) => (scene.filmed ? scene.filmed.points[scene.filmed.points.length - 1][2] / 1000 : 0)

/**
 * Filmed ball at tau seconds after the shot started: position, the travelled polyline split into the
 * tracked (solid) part and the extrapolated (dashed) part, and the hole-drop progress (0..1).
 */
export function filmedAt(scene, tau) {
  const f = scene.filmed
  if (!f) return null
  const P = f.points
  const ms = Math.max(0, tau * 1000)
  const exMs = f.extrapolatedFromMs ?? Infinity
  const endMs = P[P.length - 1][2]
  let i = 1
  while (i < P.length - 1 && P[i][2] < ms) i++
  const a = P[i - 1]
  const b = P[i]
  const k = b[2] === a[2] ? 1 : Math.min(1, Math.max(0, (Math.min(ms, endMs) - a[2]) / (b[2] - a[2])))
  const pos = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]
  const cur = Math.min(ms, endMs)
  const solid = []
  const dashed = []
  for (let j = 0; j < P.length && P[j][2] <= cur; j++) (P[j][2] <= exMs ? solid : dashed).push([P[j][0], P[j][1]])
  if (cur <= exMs) solid.push(pos)
  else {
    if (!dashed.length || dashed[dashed.length - 1][0] !== pos[0]) dashed.push(pos)
    // connect dashed part to the last solid point
    if (solid.length) dashed.unshift(solid[solid.length - 1])
  }
  const dropMs = f.dropAtMs ?? endMs
  const drop = ms >= dropMs ? Math.min(1, (ms - dropMs) / 350) : 0
  return { pos, solid, dashed, drop, started: ms > 0, done: ms >= endMs, tau }
}

/** Whole loop length: ideal roll and filmed shot run in parallel from `timing.idle`. */
export function loopSeconds(scene, timeline) {
  const filmedEnd = timeline.t0 + filmedSeconds(scene) + timeline.timing.drop + timeline.timing.hold
  return Math.max(timeline.total, filmedEnd)
}

export const EXAMPLE_NOTE = 'Beispiel – bitte im Editor anpassen'

// ---- validation / persistence -----------------------------------------------------------------

export function isValidScene(s) {
  const ok = (p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)
  if (!s || ![2, 3].includes(s.schema) || !s.surface || !Array.isArray(s.surface.outline) || s.surface.outline.length < 3) return false
  if (!s.surface.outline.every(ok)) return false
  if (!s.hole || !ok(s.hole.at) || !(s.hole.r > 0)) return false
  if (s.line && s.line.hole && !ok(s.line.hole)) return false
  if (!s.line || !ok(s.line.tee) || !Array.isArray(s.line.banks) || !s.line.banks.every(ok)) return false
  if (s.filmed && (!Array.isArray(s.filmed.points) || s.filmed.points.length < 2 || !s.filmed.points.every((p) => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite)))) return false
  if (s.camera && !(Array.isArray(s.camera.H) && s.camera.H.length === 9 && s.camera.H.every(Number.isFinite))) return false
  if ((s.obstacles || []).some((o) => !Array.isArray(o.points) || o.points.length < 3 || !o.points.every(ok))) return false
  if (s.features && (!Array.isArray(s.features) || !s.features.every((f) => validFeature(f, ok)))) return false
  if (s.portals && (!Array.isArray(s.portals) || !s.portals.every((p) => p && p.id && ok(p.entry) && Array.isArray(p.exits) && p.exits.every(ok) && (!p.via || (Array.isArray(p.via) && p.via.every(ok)))))) return false
  if (s.firstBank && !ok(s.firstBank)) return false
  if (s.teeShot && (typeof s.teeShot.text !== 'string' || (s.teeShot.at && !ok(s.teeShot.at)))) return false
  if (!validLinePortal(s, s.line, ok)) return false
  if (s.line.speed !== undefined && !isSpeed(s.line.speed)) return false
  return true
}
function validFeature(f, ok) {
  if (!f || typeof f.kind !== 'string') return false
  if (f.points && !(Array.isArray(f.points) && f.points.length >= 3 && f.points.every(ok))) return false
  for (const k of ['at', 'a', 'b', 'dir', 'landing']) if (f[k] && !ok(f[k])) return false
  if (f.kind === 'ramp' && !(f.points && f.dir)) return false
  if ((f.kind === 'steps' || f.kind === 'wave') && !(f.a && f.b && f.dir)) return false
  if (f.kind === 'water' && !f.points) return false
  if (f.kind === 'groove' && !(f.points && f.a && f.b)) return false
  if (f.kind === 'hill' && f.rInner !== undefined && !(f.rInner >= 0 && f.rInner < f.r)) return false
  return true
}
function validLinePortal(s, line, ok) {
  if (line.banksAfter && !(Array.isArray(line.banksAfter) && line.banksAfter.every(ok))) return false
  if (!line.portal) return true
  const p = (s.portals || []).find((x) => x.id === line.portal.id)
  if (!p) return false
  if (line.portal.entry && !ok(line.portal.entry)) return false
  if (line.portal.exitAt && !ok(line.portal.exitAt)) return false
  return true
}

/** Firestore cannot store nested arrays: line -> { tee:{x,y}, banks:[{x,y}], example }. holes/{n}.line */
export function lineToDoc(line) {
  const xy = ([x, y]) => ({ x, y })
  const doc = { tee: xy(line.tee), banks: (line.banks || []).map(xy), example: !!line.example }
  if (line.hole) doc.hole = xy(line.hole)
  if (line.portal) {
    doc.portal = { id: String(line.portal.id), exit: line.portal.exit || 0 }
    if (line.portal.entry) doc.portal.entry = xy(line.portal.entry)
    if (line.portal.exitAt) doc.portal.exitAt = xy(line.portal.exitAt)
    doc.banksAfter = (line.banksAfter || []).map(xy)
  }
  if (isSpeed(line.speed)) doc.speed = line.speed
  return doc
}
export function lineFromDoc(doc) {
  const pt = (p) => [Number(p.x), Number(p.y)]
  const line = { tee: pt(doc.tee), banks: (doc.banks || []).map(pt), example: !!doc.example, note: doc.example ? doc.note || EXAMPLE_NOTE : '' }
  if (doc.hole) line.hole = pt(doc.hole)
  if (doc.portal) {
    line.portal = { id: String(doc.portal.id), exit: Number(doc.portal.exit) || 0 }
    if (doc.portal.entry) line.portal.entry = pt(doc.portal.entry)
    if (doc.portal.exitAt) line.portal.exitAt = pt(doc.portal.exitAt)
    line.banksAfter = (doc.banksAfter || []).map(pt)
  }
  if (isSpeed(doc.speed)) line.speed = doc.speed
  return line
}

// ---- strength («Stärke» 1–10) ----------------------------------------------------------------------
export const isSpeed = (v) => Number.isInteger(v) && v >= 1 && v <= 10
/** Derived word: 1–3 sanft, 4–7 mittel, 8–10 kräftig. */
export function speedWord(v) {
  if (!isSpeed(v)) return ''
  return v <= 3 ? 'sanft' : v <= 7 ? 'mittel' : 'kräftig'
}
/** «Stärke 6/10 · mittel» */
export const speedLabel = (v) => (isSpeed(v) ? `Stärke ${v}/10 · ${speedWord(v)}` : '')

/** Rolling legs of the line as [a, b] pairs (the underground part of a tunnel / pipe is skipped). */
function rollingLegs(scene, line) {
  const nodes = pathNodes(scene, line)
  const legs = []
  for (let i = 1; i < nodes.length; i++) if (!isUnder(nodes, i)) legs.push([nodes[i - 1].p, nodes[i].p])
  return legs
}
const samplesOf = (legs, step = 4) => {
  const out = []
  for (const [a, b] of legs) {
    const n = Math.max(2, Math.ceil(dist(a, b) / step))
    for (let k = 0; k <= n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n])
  }
  return out
}
/** Does the rolling line cross the hazard / hill / wave feature f? (sampled) */
export function crossesFeature(scene, line, f) {
  const legs = rollingLegs(scene, line)
  if (f.kind === 'water' && f.points) return samplesOf(legs).some((p) => inRing(f.points, p))
  if (f.kind === 'hill' && f.at && f.r) {
    return samplesOf(legs).some((p) => {
      const d = dist(p, f.at)
      return d < f.r && d >= (f.rInner || 0)
    })
  }
  if (f.kind === 'wave' && f.a && f.b) {
    const n = [f.b[1] - f.a[1], f.a[0] - f.b[0]]
    const side = (p) => (p[0] - f.a[0]) * n[0] + (p[1] - f.a[1]) * n[1]
    return legs.some(([p, q]) => side(p) * side(q) < 0)
  }
  return false
}

/**
 * Simple strength recommendation: grows with the rolling length of the line and the number of banks
 * (each bank costs speed), plus a bit for ramps (uphill), tunnels / pipes and a ride on a banked curve.
 * Hazards on the way raise it: a Wassergraben (+1, at least its `minSpeed`), a ring hill around the hole
 * (+1.5, at least its `minSpeed`), wave hills across the lane (+0.5 each, at most +2). The numbers are a
 * relative scale (1–10), not physics.
 */
export function suggestSpeed(scene, line = scene.line) {
  const nodes = pathNodes(scene, line)
  let len = 0
  const banks = nodes.filter((n) => n.type === 'bank').length
  for (let i = 1; i < nodes.length; i++) {
    if (!isUnder(nodes, i)) len += dist(nodes[i - 1].p, nodes[i].p)
  }
  const feats = (scene.features || []).map((f) => f.kind)
  const portals = scene.portals || []
  let v = 2 + len / 170 + 0.7 * banks
  if (feats.includes('ramp')) v += 1.5
  const used = line.portal && portals.find((p) => p.id === line.portal.id)
  if (used) v += used.kind === 'pipe' ? 2 : 1
  let floor = 1
  let waves = 0
  for (const f of scene.features || []) {
    if (!crossesFeature(scene, line, f)) continue
    if (f.kind === 'water') {
      v += 1
      floor = Math.max(floor, f.minSpeed || 6)
    } else if (f.kind === 'hill') {
      v += 1.5
      floor = Math.max(floor, f.minSpeed || 6)
    } else if (f.kind === 'wave') waves++
  }
  v += Math.min(2, waves * 0.5)
  return Math.max(1, Math.min(10, Math.round(Math.max(v, floor))))
}

/** Limits for a line saved for everybody (holeLines/{n}.line); mirrored in firestore.rules. */
export const SHARED_LINE_LIMITS = { banks: 6, bytes: 2000, coord: 5000 }
/** Validates a line doc before it is written for everybody. Returns an error text or '' when fine. */
export function sharedLineError(scene, doc) {
  const L = SHARED_LINE_LIMITS
  const pts = [doc.tee, doc.hole, ...(doc.banks || []), ...(doc.banksAfter || []), doc.portal?.entry, doc.portal?.exitAt].filter(Boolean)
  if (!pts.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y) && Math.abs(p.x) <= L.coord && Math.abs(p.y) <= L.coord)) return 'Ungültige Koordinaten.'
  if ((doc.banks || []).length > L.banks || (doc.banksAfter || []).length > L.banks) return `Höchstens ${L.banks} Banden pro Abschnitt.`
  if (JSON.stringify(doc).length > L.bytes) return 'Linie zu gross.'
  const line = lineFromDoc(doc)
  if (scene && !validLinePortal(scene, line, (p) => Array.isArray(p) && p.every(Number.isFinite))) return 'Unbekannter Tunnel/Einlauf.'
  if (scene && !onSurface(scene, line.tee)) return 'Abschlag liegt nicht auf der Bahn.'
  if (doc.speed !== undefined && !isSpeed(doc.speed)) return 'Stärke muss eine ganze Zahl von 1 bis 10 sein.'
  return ''
}

const LS_KEY = (n) => `holeLine:v1:${n}`
/** Prototype storage of an edited line (this device only). */
export function saveLineLocal(n, line, storage = globalThis.localStorage) {
  storage.setItem(LS_KEY(n), JSON.stringify(lineToDoc({ ...line, example: false })))
}
export function loadLineLocal(n, storage = globalThis.localStorage) {
  try {
    const raw = storage.getItem(LS_KEY(n))
    return raw ? lineFromDoc(JSON.parse(raw)) : null
  } catch {
    return null
  }
}
const SPEED_KEY = (n) => `holeSpeed:v1:${n}`
/** Strength kept on this device only (used when the shared save cannot carry it yet: rules not live). */
export function saveSpeedLocal(n, speed, storage = globalThis.localStorage) {
  if (isSpeed(speed)) storage.setItem(SPEED_KEY(n), String(speed))
}
export function loadSpeedLocal(n, storage = globalThis.localStorage) {
  try {
    const v = Number(storage.getItem(SPEED_KEY(n)))
    return isSpeed(v) ? { speed: v } : null
  } catch {
    return null
  }
}
export function clearSpeedLocal(n, storage = globalThis.localStorage) {
  storage.removeItem(SPEED_KEY(n))
}
export function clearLineLocal(n, storage = globalThis.localStorage) {
  storage.removeItem(LS_KEY(n))
}

// ---- line variants («Standard», «Sicher», «Risiko», …) -------------------------------------------------
// A hole has 1..VARIANT_MAX named variants, each with its own line and strength (1–10); the FIRST one is the default.
// Documents (Firestore holeLines/{n}.variants and the local draft) are lists of { id, name, line: <lineToDoc with speed> };
// holeLines/{n}.line always mirrors variants[0].line so builds / rules that do not know variants keep working.
export const VARIANT_MAX = 4
export const VARIANT_NAME_MAX = 20
export const DEFAULT_VARIANT_NAME = 'Standard'
export const newVariantId = () => `v${Math.random().toString(36).slice(2, 8)}`
const VARIANT_ID = /^[a-z0-9]{1,12}$/

/** Error text for a variant name (trimmed), '' when fine. `others` = names of the other variants. */
export function variantNameError(name, others = []) {
  const t = String(name ?? '').trim()
  if (!t) return 'Der Name darf nicht leer sein.'
  if (t.length > VARIANT_NAME_MAX) return `Höchstens ${VARIANT_NAME_MAX} Zeichen.`
  if (others.some((o) => String(o).trim().toLowerCase() === t.toLowerCase())) return 'Diesen Namen gibt es schon.'
  return ''
}

/** Validates a variant document list before it is saved or applied. Returns an error text or '' when fine. */
export function variantsError(scene, docs) {
  if (!Array.isArray(docs) || docs.length < 1) return 'Mindestens eine Variante nötig.'
  if (docs.length > VARIANT_MAX) return `Höchstens ${VARIANT_MAX} Varianten pro Bahn.`
  const ids = new Set()
  for (const [i, d] of docs.entries()) {
    if (!d || typeof d.id !== 'string' || !VARIANT_ID.test(d.id) || ids.has(d.id)) return 'Ungültige Varianten-Kennung.'
    ids.add(d.id)
    const ne = variantNameError(d.name, docs.slice(0, i).map((o) => o.name))
    if (ne || d.name !== String(d.name).trim()) return `Variante ${i + 1}: ${ne || 'Name ohne Leerzeichen am Rand.'}`
    if (!d.line || !isSpeed(d.line.speed)) return `Variante «${d.name}»: Stärke fehlt (ganze Zahl 1 bis 10).`
    const le = sharedLineError(scene, d.line)
    if (le) return `Variante «${d.name}»: ${le}`
  }
  return ''
}
/** Internal variants [{ id, name, line, speed }] (default first) -> documents. */
export const variantsToDocs = (list) =>
  list.map((v) => ({ id: v.id, name: String(v.name).trim(), line: lineToDoc({ ...v.line, example: false, speed: v.speed ?? v.line.speed }) }))
const VAR_KEY = (n) => `holeVariants:v1:${n}`
/** Variant drafts of this device (replace the shared ones for this device only). */
export function saveVariantsLocal(n, docs, storage = globalThis.localStorage) {
  storage.setItem(VAR_KEY(n), JSON.stringify({ variants: docs }))
}
export function loadVariantsLocal(n, storage = globalThis.localStorage) {
  try {
    const raw = JSON.parse(storage.getItem(VAR_KEY(n)))
    return raw && Array.isArray(raw.variants) ? raw.variants : null
  } catch {
    return null
  }
}
export function clearVariantsLocal(n, storage = globalThis.localStorage) {
  storage.removeItem(VAR_KEY(n))
}
/** Documents -> internal variants, or null when anything is invalid (a broken list never reaches the renderer). */
function variantsFromDocs(scene, docs, source) {
  if (!docs || variantsError(scene, docs)) return null
  return docs.map((d, i) => ({ id: d.id, name: d.name, line: lineFromDoc(d.line), speed: d.line.speed, speedSource: source, speedRough: false, isDefault: i === 0 }))
}
/** The scene as it looks with variant `id` selected (line, strength, animation use it); unknown id -> default. */
export function sceneWithVariant(scene, id) {
  const v = (scene.variants || []).find((x) => x.id === id) || (scene.variants || [])[0]
  if (!v || v.id === scene.variantId) return scene
  return { ...scene, line: v.line, speed: v.speed ?? null, speedSource: v.speedSource ?? null, speedRough: !!v.speedRough, variantId: v.id }
}

// ---- registry (lazy, bundled -> works offline) --------------------------------------------------

const loaders = import.meta.glob('../data/holeScenes/*.json')
const numbers = Object.keys(loaders).map((k) => Number(k.match(/(\d+)\.json$/)[1]))
export const hasScene = (n) => numbers.includes(Number(n))

/** Loads scene n (JSON bundled as a lazy chunk), applies a local line override, adds the view. */
export async function loadScene(n, aspect, opts = {}) {
  const key = Object.keys(loaders).find((k) => k.endsWith(`/${n}.json`))
  if (!key) return null
  const mod = await loaders[key]()
  const base = mod.default || mod
  if (!isValidScene(base)) return null
  // order: this device's local draft > line saved for everybody (Firestore holeLines/{n}) > bundled JSON
  const local = opts.ignoreLocal ? null : loadLineLocal(n)
  let shared = null
  if (opts.shared) {
    try {
      const l = lineFromDoc(opts.shared)
      if (!sharedLineError(base, opts.shared)) shared = l
    } catch {
      shared = null
    }
  }
  const scene = local ? { ...base, line: local, lineSource: 'local' } : shared ? { ...base, line: shared, lineSource: 'shared' } : { ...base, lineSource: 'default' }
  // strength: same order, but a saved line without its own strength keeps the bundled default
  const pick = (l, source) => (l && isSpeed(l.speed) ? { speed: l.speed, speedSource: source } : null)
  const sp =
    pick(local, 'local') ||
    (opts.ignoreLocal ? null : pick(loadSpeedLocal(n), 'local')) ||
    pick(shared, 'shared') ||
    pick(base.line, 'default')
  scene.speed = sp ? sp.speed : null
  scene.speedSource = sp ? sp.speedSource : null
  scene.speedRough = !!sp && sp.speedSource === 'default' && !!base.line.speedRough
  // variants: this device's variant draft > variants saved for everybody > the single line above as the default variant
  const localVs = opts.ignoreLocal ? null : variantsFromDocs(base, loadVariantsLocal(n), 'local')
  const vs = localVs || (opts.sharedVariants ? variantsFromDocs(base, opts.sharedVariants, 'shared') : null)
  if (vs) {
    const lineSource = localVs ? 'local' : 'shared'
    // an old-style single-line draft of this device still wins for the default variant
    if (local && lineSource !== 'local') vs[0] = { ...vs[0], line: local, speed: scene.speed ?? vs[0].speed, speedSource: 'local' }
    scene.variants = vs
    scene.line = vs[0].line
    scene.lineSource = local && lineSource !== 'local' ? 'local' : lineSource
    scene.speed = vs[0].speed
    scene.speedSource = vs[0].speedSource
    scene.speedRough = false
  } else {
    scene.variants = [{ id: 'standard', name: DEFAULT_VARIANT_NAME, line: scene.line, speed: scene.speed, speedSource: scene.speedSource, speedRough: scene.speedRough, isDefault: true }]
  }
  scene.variantId = scene.variants[0].id
  return withView(scene, aspect)
}

