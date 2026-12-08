// Pure statistics helpers (no Firebase imports) – computed client-side from the user's
// own saved games (playedGames/{uid}/{uid}/{doc}). Raw games never leave the owner.
import { HOLE_COUNT, MAX_HITS } from './constants'

export function toDate(v) {
  if (!v) return null
  if (typeof v.toDate === 'function') return v.toDate()
  if (v instanceof Date) return v
  if (typeof v === 'number' || typeof v === 'string') return new Date(v)
  if (typeof v.seconds === 'number') return new Date(v.seconds * 1000)
  return null
}

/**
 * Normalises one Firestore game doc into
 * { id, date, holes: (number|null)[18], total, complete }.
 * Works with games saved by the new app (one player in playedGame) and by the old Vue 2 app.
 */
export function normalizeGame(id, data) {
  const date = toDate(data?.createdAt) || new Date()
  const total = Number(data?.caclHits) || 0
  const list = Array.isArray(data?.playedGame) ? data.playedGame : []
  // Pick the player whose sum matches caclHits (old app could store several players).
  const sumOf = (p) =>
    (p?.track || []).reduce((s, t) => s + (isPlayed(t) ? Number(t.hits) || 0 : 0), 0)
  const player = list.find((p) => sumOf(p) === total) || list[0]
  const holes = Array.from({ length: HOLE_COUNT }, () => null)
  ;(player?.track || []).forEach((t, i) => {
    const idx = (Number(t?.trackId) || i + 1) - 1
    if (idx >= 0 && idx < HOLE_COUNT && isPlayed(t)) holes[idx] = clampHits(t.hits)
  })
  const playedCount = holes.filter((h) => h != null).length
  const hasTrack = playedCount > 0
  return {
    id,
    date,
    holes,
    total: total || holes.reduce((s, h) => s + (h || 0), 0),
    // Without per-hole data (very old docs) we trust caclHits as a full round.
    complete: hasTrack ? playedCount === HOLE_COUNT : total > 0,
  }
}

function isPlayed(t) {
  if (!t) return false
  if (typeof t.played === 'boolean') return t.played && Number(t.hits) > 0
  return Number(t.hits) > 0
}
function clampHits(h) {
  return Math.min(MAX_HITS, Math.max(1, Number(h) || 1))
}

const round1 = (n) => Math.round(n * 10) / 10

/** Aggregated statistics for a list of normalised games (sorted by date ascending). */
export function computeStats(games) {
  const complete = games.filter((g) => g.complete)
  const totals = complete.map((g) => g.total)
  const holeSum = Array(HOLE_COUNT).fill(0)
  const holeN = Array(HOLE_COUNT).fill(0)
  const holeBest = Array(HOLE_COUNT).fill(null)
  const distribution = Array(MAX_HITS).fill(0) // index 0 => 1 Schlag
  let aces = 0
  let maxAcesInRound = 0
  games.forEach((g) => {
    let acesHere = 0
    g.holes.forEach((h, i) => {
      if (h == null) return
      holeSum[i] += h
      holeN[i]++
      holeBest[i] = holeBest[i] == null ? h : Math.min(holeBest[i], h)
      distribution[h - 1]++
      if (h === 1) acesHere++
    })
    aces += acesHere
    maxAcesInRound = Math.max(maxAcesInRound, acesHere)
  })
  const holeAvg = holeSum.map((s, i) => (holeN[i] ? round1(s / holeN[i]) : null))
  const holesPlayed = holeN.reduce((a, b) => a + b, 0)
  const bestGame = complete.reduce((b, g) => (!b || g.total < b.total ? g : b), null)
  return {
    rounds: games.length,
    completeRounds: complete.length,
    avg: totals.length ? round1(totals.reduce((a, b) => a + b, 0) / totals.length) : null,
    best: bestGame ? bestGame.total : null,
    bestDate: bestGame ? bestGame.date : null,
    worst: totals.length ? Math.max(...totals) : null,
    holeAvg,
    holeBest,
    holesPlayed,
    distribution,
    aces,
    aceRate: holesPlayed ? round1((aces / holesPlayed) * 100) : 0,
    maxAcesInRound,
  }
}

/** Data for publicStats/{uid} – aggregates only, no raw games. */
export function toPublicStats(stats, displayName) {
  return {
    displayName: String(displayName || '').trim().slice(0, 30),
    rounds: stats.rounds,
    avg: stats.avg,
    best: stats.best,
    holeAvg: stats.holeAvg.map((v) => (v == null ? null : v)),
    aces: stats.aces,
  }
}

/** Heat colour for a per-hole average (1 = great/green … 4+ = red). */
export function heatColor(avg) {
  if (avg == null) return 'rgba(255,255,255,0.06)'
  const t = Math.min(1, Math.max(0, (avg - 1.3) / 2.7))
  // green (61,220,151) -> sun (255,210,63) -> red (255,90,79)
  const mix = (a, b, k) => Math.round(a + (b - a) * k)
  const [r, g, b] =
    t < 0.5
      ? [mix(61, 255, t * 2), mix(220, 210, t * 2), mix(151, 63, t * 2)]
      : [mix(255, 255, (t - 0.5) * 2), mix(210, 90, (t - 0.5) * 2), mix(63, 79, (t - 0.5) * 2)]
  return `rgba(${r},${g},${b},0.85)`
}
