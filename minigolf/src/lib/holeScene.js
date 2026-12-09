// Hole diagram ("Bahn-Diagramm"): data-driven top-down scene + bank-shot animation. Pure helpers,
// no Vue / DOM imports (except the optional localStorage override helpers at the bottom).
//
// Scene JSON  (src/data/holeScenes/<n>.json, schema 2 or 3) – coordinates in 1/100 lane widths, y down:
//   surface.outline  [[x,y],…]  closed ring = the playing surface; its edges are the BORDER (Bande)
//   obstacles        [{ kind, points:[[x,y],…] }]  extra closed rings inside the surface (bankable)
//   hole             { at:[x,y], r }
//   line             { tee:[x,y], banks:[[x,y],…], example?, note? }   <- editable part
//   confidence       'gut' | 'grob'  (optional; 'grob' = rough trace from video, shown with a hint)
//   filmed           { label, points:[[x,y,tMs],…], extrapolatedFromMs?, dropAtMs?, outcome?, notes? }  (optional, schema 3)
//   camera           { H:[9 numbers], size:[w,h] }  homography units -> video image px (view «Wie im Video»)
//   context          { pavingMargin, landmarks:[{ kind:'lamp'|'tree', at:[x,y], r }] }  (decoration)
// The ball path is tee -> bank 1 -> … -> bank n -> hole, straight segments only.
// Bank points always sit ON a border edge (snapToBorder).

const EPS = 1e-9

export const DEFAULT_TIMING = { idle: 0.9, bankPause: 0.35, drop: 0.5, hold: 1.5 }

// ---- geometry --------------------------------------------------------------------------------

export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])

/** All closed rings whose edges act as border. */
export function rings(scene) {
  return [scene.surface.outline, ...(scene.obstacles || []).map((o) => o.points)]
}

/** Border edges: [{ a, b, ring, index, len }] */
export function borderEdges(scene) {
  const out = []
  rings(scene).forEach((pts, ring) => {
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i]
      const b = pts[(i + 1) % pts.length]
      out.push({ a, b, ring, index: i, len: dist(a, b) })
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
  return !(scene.obstacles || []).some((o) => inRing(o.points, p))
}

/** Hole position: the line may carry its own (edited) hole position, default = scene.hole.at. */
export const holeOf = (scene, line = scene.line) => (line && line.hole) || scene.hole.at

/** Ball path: tee, banks, hole. */
export function pathPoints(scene, line = scene.line) {
  return [line.tee, ...(line.banks || []), holeOf(scene, line)]
}

export function pathLength(pts) {
  let l = 0
  for (let i = 1; i < pts.length; i++) l += dist(pts[i - 1], pts[i])
  return l
}

/** Angle in degrees between the incoming and outgoing leg at a bank point (reflection law check). */
export function bankAngles(scene, line = scene.line) {
  const pts = pathPoints(scene, line)
  return (line.banks || []).map((bk, i) => {
    const prev = pts[i]
    const next = pts[i + 2]
    const s = snapToBorder(scene, bk)
    const n = s.normal
    const din = unit([bk[0] - prev[0], bk[1] - prev[1]])
    const dout = unit([next[0] - bk[0], next[1] - bk[1]])
    // angle to the normal: incident uses -din (pointing back to the tee), reflected uses dout
    const ai = angleDeg(n, [-din[0], -din[1]])
    const ao = angleDeg(n, dout)
    return { incidence: ai, reflection: ao, diff: Math.abs(ai - ao) }
  })
}
const unit = (v) => {
  const l = Math.hypot(v[0], v[1]) || 1
  return [v[0] / l, v[1] / l]
}
const angleDeg = (a, b) => (Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1]))) * 180) / Math.PI

/** Do all legs stay on the playing surface? (sampled; tolerance for points on the border) */
export function legsOnSurface(scene, line = scene.line) {
  const pts = pathPoints(scene, line)
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]
    const b = pts[i]
    const n = Math.max(8, Math.ceil(dist(a, b) / 6))
    for (let k = 1; k < n; k++) {
      const t = k / n
      const p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
      if (!onSurface(scene, p) && !nearBorder(scene, p, 1.5)) return false
    }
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
  const tee = line.tee
  const hole = holeOf(scene, line)
  const found = []
  for (const e of borderEdges(scene)) {
    if (e.len < minEdge) continue
    const d = [(e.b[0] - e.a[0]) / e.len, (e.b[1] - e.a[1]) / e.len]
    const rel = [hole[0] - e.a[0], hole[1] - e.a[1]]
    const along = rel[0] * d[0] + rel[1] * d[1]
    const foot = [e.a[0] + d[0] * along, e.a[1] + d[1] * along]
    const mirror = [2 * foot[0] - hole[0], 2 * foot[1] - hole[1]]
    // intersection of tee->mirror with the edge line
    const r = [mirror[0] - tee[0], mirror[1] - tee[1]]
    const den = r[0] * d[1] - r[1] * d[0]
    if (Math.abs(den) < EPS) continue
    const w = [e.a[0] - tee[0], e.a[1] - tee[1]]
    const t = (w[0] * d[1] - w[1] * d[0]) / den
    const u = (w[0] * r[1] - w[1] * r[0]) / den
    if (t <= 0.02 || t >= 0.98 || u < 0 || u > e.len) continue
    const p = [tee[0] + r[0] * t, tee[1] + r[1] * t]
    const cand = { point: p.map((v) => Math.round(v * 10) / 10), path: dist(tee, p) + dist(p, hole), edge: e }
    if (!legsOnSurface(scene, { tee, banks: [cand.point], hole })) continue
    if (found.some((f) => dist(f.point, cand.point) < 40)) continue
    found.push(cand)
  }
  return found.sort((a, b) => a.path - b.path)
}

// ---- timeline & state --------------------------------------------------------------------------

/** Roll time for a path of length `len` (units): longer paths roll longer, within sane bounds. */
export function rollSeconds(len) {
  return Math.max(2.4, Math.min(5.5, 1.9 + len / 420))
}
/** Position along the path (0..1 of the length) after u (0..1) of the roll time: friction, ends at rest. */
export const rollEase = (u) => 1 - Math.pow(1 - Math.min(1, Math.max(0, u)), 1.6)

export function buildTimeline(scene, line = scene.line, timing = DEFAULT_TIMING) {
  const pts = pathPoints(scene, line)
  const len = pathLength(pts)
  const roll = rollSeconds(len)
  const nb = (line.banks || []).length
  const cum = [0]
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + dist(pts[i - 1], pts[i]))
  const t0 = timing.idle
  // time at which the ball has covered distance s (inverse of rollEase)
  const timeAt = (s) => roll * (1 - Math.pow(1 - Math.min(1, s / len), 1 / 1.6))
  const hits = []
  for (let k = 1; k <= nb; k++) hits.push({ index: k - 1, s: cum[k], t: t0 + timeAt(cum[k]) + timing.bankPause * (k - 1), point: pts[k] })
  const tRollEnd = t0 + roll + timing.bankPause * nb
  return {
    pts, len, roll, cum, hits, t0, tRollEnd,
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
  return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * f, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * f, i - 1]
}

/**
 * Everything the renderer needs at time t (seconds): ball position, travelled polyline, which bank
 * has just been hit (and how long ago), hole drop, ...
 */
export function stateAt(scene, t, line = scene.line, timeline = buildTimeline(scene, line)) {
  const tl = timeline
  const { pts, cum, len, roll, hits, timing } = tl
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
  const hole = holeOf(scene, line)
  let ball = { pos: [bx, by], scale: 1, alpha: 1 }
  let phase = 'idle'
  if (t >= tl.t0) phase = 'roll'
  if (t >= tl.tRollEnd) phase = 'drop'
  if (t >= tl.tDropEnd) phase = 'hold'
  let drop = 0
  if (phase === 'drop' || phase === 'hold') {
    drop = Math.min(1, (t - tl.tRollEnd) / (timing.drop * 0.7))
    ball = { pos: hole.slice(), scale: 1 - 0.85 * drop, alpha: 1 - drop }
  }
  const bankState = hits.map((h) => ({
    index: h.index,
    point: h.point,
    hit: t >= h.t,
    age: t >= h.t ? t - h.t : -1, // seconds since the impact
  }))
  const lastHit = [...bankState].reverse().find((b) => b.hit) || null
  return {
    phase, t, ball, travelled, bankState, lastHit, drop,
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
  const b = boundsOf(scene.surface.outline)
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
  return true
}

/** Firestore cannot store nested arrays: line -> { tee:{x,y}, banks:[{x,y}], example }. holes/{n}.line */
export function lineToDoc(line) {
  const xy = ([x, y]) => ({ x, y })
  const doc = { tee: xy(line.tee), banks: (line.banks || []).map(xy), example: !!line.example }
  if (line.hole) doc.hole = xy(line.hole)
  return doc
}
export function lineFromDoc(doc) {
  const pt = (p) => [Number(p.x), Number(p.y)]
  const line = { tee: pt(doc.tee), banks: (doc.banks || []).map(pt), example: !!doc.example, note: doc.example ? doc.note || EXAMPLE_NOTE : '' }
  if (doc.hole) line.hole = pt(doc.hole)
  return line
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
export function clearLineLocal(n, storage = globalThis.localStorage) {
  storage.removeItem(LS_KEY(n))
}

// ---- registry (lazy, bundled -> works offline) --------------------------------------------------

const loaders = import.meta.glob('../data/holeScenes/*.json')
const numbers = Object.keys(loaders).map((k) => Number(k.match(/(\d+)\.json$/)[1]))
export const hasScene = (n) => numbers.includes(Number(n))

/** Loads scene n (JSON bundled as a lazy chunk), applies a local line override, adds the view. */
export async function loadScene(n, aspect) {
  const key = Object.keys(loaders).find((k) => k.endsWith(`/${n}.json`))
  if (!key) return null
  const mod = await loaders[key]()
  const base = mod.default || mod
  if (!isValidScene(base)) return null
  const local = loadLineLocal(n)
  const scene = local ? { ...base, line: local } : base
  return withView(scene, aspect)
}

