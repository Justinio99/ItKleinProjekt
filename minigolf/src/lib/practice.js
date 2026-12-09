// Practice mode ("Trainingsmodus"): pure helpers + local persistence (no Firebase, no Vue).
//
// Practice data lives ONLY on this device (localStorage) and is deliberately kept apart from the
// saved rounds: it never reaches playedGames, publicStats, stats, handicap, rankings or seasons.
//
// Storage layout (one key, versioned):
//   { v: 1,
//     active:   Session | null,          running session (auto-saved after every attempt)
//     sessions: Session[],               finished sessions, oldest first
//     lastSetup: { holes: number[], target: number } }
//   Session = { id, startedAt, endedAt|null, holes: number[], target: 1..7,
//               attempts: [{ h: hole 1..18, s: strokes 1..7, t: epochMillis }] }
//
// "Success" = strokes <= session.target (default 2, adjustable per session).

import { HOLE_COUNT, MAX_HITS } from './constants'

export const PRACTICE_KEY = 'mcbern.practice.v1'
export const DEFAULT_TARGET = 2
export const MAX_SESSIONS = 300 // keep the history bounded (oldest finished sessions drop off)

const isHole = (n) => Number.isInteger(n) && n >= 1 && n <= HOLE_COUNT
const isStrokes = (n) => Number.isInteger(n) && n >= 1 && n <= MAX_HITS
const isTime = (n) => typeof n === 'number' && Number.isFinite(n) && n > 0

export function newId() {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`
}

/** Unique, sorted hole numbers 1..18. */
export function normalizeHoles(list) {
  return [...new Set((Array.isArray(list) ? list : []).map(Number).filter(isHole))].sort((a, b) => a - b)
}

export function normalizeTarget(t) {
  const n = Number(t)
  return isStrokes(n) ? n : DEFAULT_TARGET
}

function sanitizeAttempt(a) {
  if (!a || typeof a !== 'object' || !isHole(a.h) || !isStrokes(a.s)) return null
  return { h: a.h, s: a.s, t: isTime(a.t) ? a.t : 0 }
}

export function sanitizeSession(raw) {
  if (!raw || typeof raw !== 'object') return null
  const holes = normalizeHoles(raw.holes)
  const attempts = (Array.isArray(raw.attempts) ? raw.attempts : []).map(sanitizeAttempt).filter(Boolean)
  // holes that were attempted but are missing from the selection (corrupt data) are added back
  for (const a of attempts) if (!holes.includes(a.h)) holes.push(a.h)
  holes.sort((a, b) => a - b)
  if (!holes.length) return null
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : newId(),
    startedAt: isTime(raw.startedAt) ? raw.startedAt : attempts[0]?.t || Date.now(),
    endedAt: isTime(raw.endedAt) ? raw.endedAt : null,
    holes,
    target: normalizeTarget(raw.target),
    attempts,
  }
}

export function emptyData() {
  return { v: 1, active: null, sessions: [], lastSetup: { holes: [], target: DEFAULT_TARGET } }
}

/** Cleans whatever was stored; never throws. */
export function sanitizeData(raw) {
  const out = emptyData()
  if (!raw || typeof raw !== 'object') return out
  out.active = sanitizeSession(raw.active)
  if (out.active) out.active.endedAt = null
  const seen = new Set()
  out.sessions = (Array.isArray(raw.sessions) ? raw.sessions : [])
    .map(sanitizeSession)
    .filter((s) => s && s.attempts.length && !seen.has(s.id) && seen.add(s.id))
    .map((s) => ({ ...s, endedAt: s.endedAt || s.attempts[s.attempts.length - 1].t || s.startedAt }))
    .sort((a, b) => a.startedAt - b.startedAt)
    .slice(-MAX_SESSIONS)
  const ls = raw.lastSetup
  if (ls && typeof ls === 'object') {
    out.lastSetup = { holes: normalizeHoles(ls.holes), target: normalizeTarget(ls.target) }
  }
  return out
}

export function readPractice(storage = globalThis.localStorage) {
  try {
    return sanitizeData(JSON.parse(storage?.getItem(PRACTICE_KEY) || 'null'))
  } catch {
    return emptyData()
  }
}

export function writePractice(data, storage = globalThis.localStorage) {
  try {
    storage?.setItem(PRACTICE_KEY, JSON.stringify(data))
    return true
  } catch {
    return false // storage full / disabled: keep working in memory
  }
}

// ---------------------------------------------------------------- sessions

export function createSession(holes, target, now = Date.now()) {
  const list = normalizeHoles(holes)
  if (!list.length) throw new Error('Wähle mindestens eine Bahn.')
  return { id: newId(), startedAt: now, endedAt: null, holes: list, target: normalizeTarget(target), attempts: [] }
}

/**
 * Number of practice sessions that count for «Trainingsfleiss»: finished sessions with at least
 * one attempt, plus the running session once it has an attempt.
 */
export function countedSessions(data) {
  const finished = (data?.sessions || []).filter((s) => s.attempts.length).length
  return finished + (data?.active?.attempts?.length ? 1 : 0)
}

/** All sessions (running one last) that have attempts on `hole`. Chronological. */
export function sessionsForHole(data, hole, { includeActive = true } = {}) {
  const list = [...(data?.sessions || [])]
  if (includeActive && data?.active) list.push(data.active)
  return list
    .filter((s) => s.attempts.some((a) => a.h === hole))
    .sort((a, b) => a.startedAt - b.startedAt)
}

const round = (n, d = 2) => {
  const f = 10 ** d
  return Math.round(n * f) / f
}

function summarize(attempts, targetOf) {
  const n = attempts.length
  if (!n) {
    return { attempts: 0, aces: 0, aceRate: null, average: null, best: null, successes: 0, successRate: null }
  }
  let sum = 0
  let aces = 0
  let successes = 0
  let best = Infinity
  for (const a of attempts) {
    sum += a.s
    if (a.s === 1) aces++
    if (a.s <= targetOf(a)) successes++
    best = Math.min(best, a.s)
  }
  return {
    attempts: n,
    aces,
    aceRate: round(aces / n, 3),
    average: round(sum / n),
    best,
    successes,
    successRate: round(successes / n, 3),
  }
}

/** Stats of one session on one hole (uses the session's own target). */
export function sessionHoleStats(session, hole) {
  const attempts = session.attempts.filter((a) => a.h === hole)
  return { sessionId: session.id, date: session.startedAt, target: session.target, ...summarize(attempts, () => session.target) }
}

/** Totals of a whole session (all holes), success judged with the session target. */
export function sessionSummary(session) {
  const holes = normalizeHoles(session.attempts.map((a) => a.h))
  return { holes, ...summarize(session.attempts, () => session.target) }
}

/**
 * Trend over the last sessions for one hole.
 * Points: per-session average of the last `window` sessions (oldest → newest).
 * Direction compares the newest session with the mean of up to `compare` sessions before it:
 * lower average = better. Needs at least 2 sessions.
 */
export function holeTrend(points, { compare = 3, epsilon = 0.05 } = {}) {
  if (points.length < 2) return { direction: 'none', delta: null }
  const last = points[points.length - 1].average
  const prev = points.slice(Math.max(0, points.length - 1 - compare), points.length - 1)
  const base = prev.reduce((s, p) => s + p.average, 0) / prev.length
  const delta = round(last - base)
  if (delta <= -epsilon) return { direction: 'better', delta }
  if (delta >= epsilon) return { direction: 'worse', delta }
  return { direction: 'same', delta }
}

/**
 * Overall practice stats for one hole across all sessions (incl. the running one).
 * Success is judged per session with that session's target.
 */
export function holePracticeStats(data, hole, { window = 6 } = {}) {
  const sessions = sessionsForHole(data, hole)
  const attempts = []
  const points = []
  for (const s of sessions) {
    const own = s.attempts.filter((a) => a.h === hole).map((a) => ({ ...a, target: s.target }))
    attempts.push(...own)
    points.push(sessionHoleStats(s, hole))
  }
  const recent = points.slice(-window)
  return {
    hole,
    sessions: sessions.length,
    ...summarize(attempts, (a) => a.target),
    points: recent,
    trend: holeTrend(points),
  }
}

/** Per-hole overview for all 18 holes. */
export function allHoleStats(data, opts) {
  return Array.from({ length: HOLE_COUNT }, (_, i) => holePracticeStats(data, i + 1, opts))
}

/** Totals over everything (for the history header). */
export function practiceTotals(data) {
  const sessions = [...(data?.sessions || [])]
  if (data?.active?.attempts?.length) sessions.push(data.active)
  const attempts = sessions.flatMap((s) => s.attempts.map((a) => ({ ...a, target: s.target })))
  const holes = new Set(attempts.map((a) => a.h))
  return { sessions: countedSessions(data), holes: holes.size, ...summarize(attempts, (a) => a.target) }
}

// ---------------------------------------------------------------- formatting

export const pct = (r) => (r == null ? '–' : `${Math.round(r * 100)} %`)
export const avg = (n) =>
  n == null ? '–' : n.toLocaleString('de-CH', { minimumFractionDigits: 1, maximumFractionDigits: 2 })

const dayFmt = new Intl.DateTimeFormat('de-CH', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' })
const timeFmt = new Intl.DateTimeFormat('de-CH', { hour: '2-digit', minute: '2-digit' })
export const formatDay = (t) => (isTime(t) ? dayFmt.format(new Date(t)) : '')
export const formatTime = (t) => (isTime(t) ? timeFmt.format(new Date(t)) : '')

/** "3, 7, 12" / "1–18" style list of holes. */
export function holesLabel(holes) {
  const list = normalizeHoles(holes)
  if (list.length === HOLE_COUNT) return 'Alle 18 Bahnen'
  const parts = []
  let i = 0
  while (i < list.length) {
    let j = i
    while (j + 1 < list.length && list[j + 1] === list[j] + 1) j++
    parts.push(j - i >= 2 ? `${list[i]}–${list[j]}` : list.slice(i, j + 1).join(', '))
    i = j + 1
  }
  return parts.join(', ')
}
