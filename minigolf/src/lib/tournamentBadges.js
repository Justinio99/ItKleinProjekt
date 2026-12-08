// Which tournament badges a (closed) tournament earns the viewer. Pure.
import { buildLeaderboard, STATUS } from './tournaments'

/** Minimum number of ranked players for "Podest" / "Sieger" to mean something. */
export const MIN_RANKED = 3

/**
 * @returns {string[]} feature keys: 'tournament_finished' (≥ 1 counted round in a closed
 * tournament), 'tournament_podium' (rank 1–3), 'tournament_win' (rank 1) – ranking by gross score.
 */
export function tournamentFeatureKeys(tournament, entries, participants, uid) {
  if (!tournament || tournament.status !== STATUS.closed || !uid) return []
  const rows = buildLeaderboard(entries || [], tournament, { participants: participants || [] })
  const me = rows.find((r) => r.uid === uid)
  if (!me || !me.countedCount) return []
  const keys = ['tournament_finished']
  const ranked = rows.filter((r) => r.countedCount > 0).length
  if (ranked >= MIN_RANKED && me.rank <= 3) keys.push('tournament_podium')
  if (ranked >= MIN_RANKED && me.rank === 1) keys.push('tournament_win')
  return keys
}
