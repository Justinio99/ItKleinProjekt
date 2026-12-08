// Live tournament leaderboard (Live-Rangliste) – pure helpers, no Firebase / Vue imports.
//
// Anti-cheat model (see lib/tournaments.js): only entries with status 'confirmed' count.
// The live board therefore
//   - ranks ONLY confirmed results (the "official" ranking, built by buildLeaderboard()),
//   - lists entries still waiting for the Zähler ('pending_marker') or for the Turnierleiter
//     ('review') in a separate, muted "unbestätigt" list. They never move anybody in the
//     ranking. The total of a 'review' entry is NOT shown (it was flagged as suspicious, so it
//     must not be put on a big screen before it is released),
//   - never shows rejected entries.
import { buildLeaderboard, ENTRY, toDate } from './tournaments'
import { HOLE_COUNT } from './constants'

/** Number of holes with a recorded score in an entry (entries are 18/18 today; partial is future-proof). */
export function holesPlayed(entry) {
  const hits = Array.isArray(entry?.hits) ? entry.hits : []
  return hits.filter((h) => Number.isFinite(h) && h > 0).length
}

const round1 = (v) => Math.round(v * 10) / 10

/**
 * Builds everything the live view needs.
 *   rows         ranked players with at least one confirmed round: rank (shared on ties),
 *                score, gap to the leader (null when not comparable), holes (partial info)
 *   unconfirmed  entries waiting for confirmation / review, newest first, muted in the UI
 *   waiting      participants without any round at all yet (names only)
 */
export function buildLiveBoard(entries, tournament, options = {}) {
  const all = buildLeaderboard(entries, tournament, options)
  const ranked = all.filter((r) => r.countedCount > 0)
  const leader = ranked[0] || null

  const rows = ranked.map((r) => {
    const counted = r.rounds.filter((e) => r.countedIds.has(e.id))
    const minHoles = counted.length ? Math.min(...counted.map(holesPlayed)) : 0
    const comparable = leader && r.scoreIsAvg === leader.scoreIsAvg && r.score != null && leader.score != null
    return {
      ...r,
      holes: minHoles,
      partial: minHoles < HOLE_COUNT,
      gap: comparable ? round1(r.score - leader.score) : null,
      leader: r.rank === 1,
    }
  })

  const unconfirmed = entries
    .filter((e) => e.status === ENTRY.pending || e.status === ENTRY.review)
    .map((e) => ({
      id: e.id,
      uid: e.uid,
      displayName: e.displayName || 'Mitglied',
      status: e.status,
      total: e.status === ENTRY.pending ? e.total : null, // flagged totals stay hidden
      markerName: e.markerName || '',
      holes: holesPlayed(e),
      at: toDate(e.createdAt)?.getTime() || 0,
    }))
    .sort((a, b) => b.at - a.at || a.displayName.localeCompare(b.displayName, 'de-CH'))

  // Participants with an entry in the unconfirmed list are not "waiting" (they already show there).
  const hasOpen = new Set(unconfirmed.map((u) => u.uid))
  const waiting = all.filter((r) => !r.countedCount && !hasOpen.has(r.uid)).map((r) => ({ uid: r.uid, displayName: r.displayName }))

  return { rows, unconfirmed, waiting, leader }
}

/** Gap label: '' for the leader (or ties with the leader), '+3', '+0.5', or null when not comparable. */
export function formatGap(row) {
  if (row.gap == null) return null
  if (row.gap === 0) return ''
  const v = Number.isInteger(row.gap) ? String(row.gap) : row.gap.toFixed(1)
  return `+${v}`
}

/**
 * Compares two ranked lists (rows from buildLiveBoard) and returns { [uid]: 'up' | 'down' | 'new' }
 * for rows whose rank changed or that just appeared. `prev` null/empty => nothing is flagged
 * (first render must not flash).
 */
export function rankMoves(prev, next) {
  const moves = {}
  if (!prev || !prev.length) return moves
  const before = new Map(prev.map((r) => [r.uid, r.rank]))
  for (const r of next) {
    if (!before.has(r.uid)) moves[r.uid] = 'new'
    else if (r.rank < before.get(r.uid)) moves[r.uid] = 'up'
    else if (r.rank > before.get(r.uid)) moves[r.uid] = 'down'
  }
  return moves
}

/**
 * Auto-scroll state machine for the big screen. Given the current position, the maximum
 * scroll offset and the direction, returns the next { top, dir, wait } where `wait` is the
 * number of ticks to pause (at the top / bottom).
 */
export function nextScroll({ top, max, dir, wait }, step = 1, pauseTicks = 100) {
  if (max <= 0) return { top: 0, dir: 1, wait: pauseTicks } // fits: stay at the top, pause before the first scroll
  if (wait > 0) return { top, dir, wait: wait - 1 }
  const t = Math.min(max, Math.max(0, top + dir * step))
  if (dir === 1 && t >= max) return { top: max, dir: -1, wait: pauseTicks }
  if (dir === -1 && t <= 0) return { top: 0, dir: 1, wait: pauseTicks }
  return { top: t, dir, wait: 0 }
}
