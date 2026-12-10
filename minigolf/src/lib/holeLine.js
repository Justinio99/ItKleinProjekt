// Animated ideal line over a hole video ("Ideallinie"): pure helpers, no Vue / DOM imports.
//
// Data (prototype: public/hole-videos/bahn<N>-line.json, later holes/{n} in Firestore):
//   video  { width, height, fps, durationMs }
//   line   { points: [[x, y, tMs], …], banks: [[x, y, tMs?], …], durationMs }
//            x/y are normalised (0..1) in a fixed "world" reference frame of the video;
//            tMs is the clip time at which the ball reaches that point.
//   camera { fps, homographies: [[h11 h12 h13 h21 h22 h23 h31 h32], …] }  (h33 = 1)
//            one homography per video frame mapping world -> current frame (normalised 0..1).
//            It stabilises a hand-held camera, so the line "sticks" to the track.
// A video from a fixed tripod needs no camera track: omit `camera` and the world frame is the frame.

import { buildTimeline, stateAt } from './holeScene'

const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0]

/** Homography (8 numbers) at clip time `tSec`, linearly interpolated between video frames. */
export function cameraAt(camera, tSec) {
  const hs = camera && camera.homographies
  if (!hs || !hs.length) return IDENTITY
  const pos = Math.min(Math.max(tSec * (camera.fps || 30), 0), hs.length - 1)
  const i = Math.floor(pos)
  const j = Math.min(i + 1, hs.length - 1)
  const f = pos - i
  if (f === 0 || i === j) return hs[i]
  return hs[i].map((v, k) => v + (hs[j][k] - v) * f)
}

/** Projects a world point through a homography -> normalised frame coordinates. */
export function project(h, x, y) {
  const w = h[6] * x + h[7] * y + 1
  return [(h[0] * x + h[1] * y + h[2]) / w, (h[3] * x + h[4] * y + h[5]) / w]
}

/** Ball position (world coords) at clip time `tMs`; waits at the tee, rests in the hole. */
export function ballAt(points, tMs) {
  if (!points || !points.length) return null
  const first = points[0]
  const last = points[points.length - 1]
  if (tMs <= first[2]) return [first[0], first[1]]
  if (tMs >= last[2]) return [last[0], last[1]]
  let k = 1
  while (k < points.length && points[k][2] < tMs) k++
  const a = points[k - 1]
  const b = points[k]
  const span = b[2] - a[2] || 1
  const f = (tMs - a[2]) / span
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]
}

/** Points the ball has already passed (world coords) + its current position = the drawn line. */
export function travelled(points, tMs) {
  const ball = ballAt(points, tMs)
  if (!ball || tMs < points[0][2]) return []
  const done = points.filter((p) => p[2] <= tMs).map((p) => [p[0], p[1]])
  return [...done, ball]
}

/** Bank contacts already hit at `tMs` (those without a time are always shown). */
export function banksHit(banks, tMs) {
  return (banks || []).filter((b) => b[2] == null || b[2] <= tMs)
}

/** Normalised point list -> SVG `d` string in a viewBox of `w` x `h`. */
export function toPath(points, w, h) {
  return points.map(([x, y], i) => `${i ? 'L' : 'M'}${(x * w).toFixed(1)} ${(y * h).toFixed(1)}`).join(' ')
}

/** Minimal validation so a broken / half-edited document never reaches the renderer. */
export function isValidLine(data) {
  const l = data && data.line
  if (!l || !Array.isArray(l.points) || l.points.length < 2) return false
  const ok = (p) => Array.isArray(p) && p.length >= 2 && p.slice(0, 2).every((n) => Number.isFinite(n))
  if (!l.points.every((p) => ok(p) && Number.isFinite(p[2]))) return false
  for (let i = 1; i < l.points.length; i++) if (l.points[i][2] < l.points[i - 1][2]) return false
  if (l.banks && !l.banks.every(ok)) return false
  const hs = data.camera && data.camera.homographies
  if (hs && !hs.every((h) => Array.isArray(h) && h.length === 8 && h.every(Number.isFinite))) return false
  return true
}

/** Prototype registry: holes that have an animated ideal-line video. */
const ANIMATIONS = {
  1: { video: '/hole-videos/bahn1.mp4', poster: '/hole-videos/bahn1-poster.jpg', data: '/hole-videos/bahn1-line.json' },
}
export function holeAnimation(number) {
  return ANIMATIONS[number] || null
}

// ---- one line for the drawing AND the video overlay ------------------------------------------------------
// The overlay used to carry its own baked tee -> hole line (old geometry, own timing). It is now derived from the
// scene line (device draft > Firestore holeLines/{n} > bundled suggestion, resolved by loadScene): same path, same bank
// points, same ball motion (stateAt of the scene timeline) – only mapped into the video's world frame and stretched
// onto the time window in which the real ball is in the clip.

/** scene units -> normalised world coordinates of the video (scene.camera.H maps units -> reference-frame pixels). */
export function worldMapper(scene) {
  const H = scene.camera.H
  const [w, h] = scene.camera.size
  return (p) => {
    const d = H[6] * p[0] + H[7] * p[1] + H[8]
    return [(H[0] * p[0] + H[1] * p[1] + H[2]) / d / w, (H[3] * p[0] + H[4] * p[1] + H[5]) / d / h]
  }
}

/**
 * Overlay data for the video: `base` (the prototype document: camera track, clip window = time of its first / last line
 * point) with line.points / line.banks replaced by the scene line. Returns `base` unchanged when the scene has no camera
 * or no valid suggestion (line.unsolved).
 */
export function lineFromScene(scene, base, steps = 64) {
  if (!scene || !scene.camera || !scene.line || scene.line.unsolved) return base
  const toWorld = worldMapper(scene)
  const tl = buildTimeline(scene, scene.line)
  const tA = tl.t0
  const tB = tl.tRollEnd
  const clipA = base.line.points[0][2]
  const clipB = base.line.points[base.line.points.length - 1][2]
  const toClip = (t) => Math.round(clipA + ((Math.min(Math.max(t, tA), tB) - tA) / (tB - tA)) * (clipB - clipA))
  const times = new Set()
  for (let i = 0; i <= steps; i++) times.add(tA + ((tB - tA) * i) / steps)
  for (const h of tl.hits) {
    times.add(h.t)
    times.add(h.t + tl.timing.bankPause)
  }
  const points = [...times]
    .sort((a, b) => a - b)
    .map((t) => {
      const w = toWorld(stateAt(scene, t, scene.line, tl).ball.pos)
      return [+w[0].toFixed(5), +w[1].toFixed(5), toClip(t)]
    })
  const banks = tl.hits.map((h) => {
    const w = toWorld(h.point)
    return [+w[0].toFixed(5), +w[1].toFixed(5), toClip(h.t)]
  })
  return { ...base, line: { ...base.line, points, banks, durationMs: clipB, note: 'aus der Szenen-Linie abgeleitet' } }
}
