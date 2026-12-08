/**
 * Handicap system for Minigolf Bern-Waldau.
 *
 * Pure functions only (no Vue, no Firebase) so that other features
 * (statistics, club comparison, tournaments) can reuse them and so they
 * are easy to unit-test.
 *
 * PROPOSAL (not yet agreed with Justin):
 *   handicap = average of the best `bestOf` of the last `windowSize`
 *              counted 18-hole rounds − `referenceScore`,
 *   rounded to `decimals` places, clamped to [minHandicap, maxHandicap].
 *   With fewer than `minRounds` counted rounds the handicap is "provisorisch".
 *   Net score = gross − handicap.
 */

import { HOLE_COUNT } from './constants'

/** All tunable parameters of the handicap formula in one place. */
export const HANDICAP_CONFIG = Object.freeze({
  /** Course reference ("Standard"). 36 = Par 2 × 18 holes on the concrete course. */
  referenceScore: 36,
  /** Only the last N counted rounds are considered. */
  windowSize: 8,
  /** …and of those, the best (lowest) M are averaged. */
  bestOf: 4,
  /** Fewer counted rounds than this → handicap is provisional. */
  minRounds: 3,
  /** Upper cap (beginners). */
  maxHandicap: 36,
  /** Lower cap (players better than the reference get a negative handicap). */
  minHandicap: -10,
  /** Rounding of the handicap value. */
  decimals: 1,
  /**
   * Optional limit on how much the handicap may move from one counted round to
   * the next (in handicap points). null = no limit.
   */
  maxChangePerRound: null,
})

/** Lowest / highest theoretically possible score for a full 18-hole round. */
const MIN_ROUND_SCORE = HOLE_COUNT * 1
const MAX_ROUND_SCORE = HOLE_COUNT * 7

export function roundTo(value, decimals = 1) {
  const f = 10 ** decimals
  return Math.round((value + Number.EPSILON) * f) / f
}

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v))
}

/** Converts Firestore Timestamps, Dates, millis or ISO strings to a Date (or null). */
export function toDate(v) {
  if (!v) return null
  if (typeof v.toDate === 'function') return v.toDate()
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v
  if (typeof v === 'number') return new Date(v)
  if (typeof v === 'string') {
    const d = new Date(v)
    return Number.isNaN(d.getTime()) ? null : d
  }
  if (typeof v.seconds === 'number') return new Date(v.seconds * 1000)
  return null
}

/**
 * Normalises one saved game into { id, date, score, holes }.
 *
 * Accepts:
 *  - a number (gross score of a complete round)
 *  - { score | hits | caclHits, date | createdAt }
 *  - a Firestore doc playedGames/{uid}/{uid}/{doc}: { playedGame, caclHits, createdAt }
 *    where playedGame is the legacy array [{ track: [{ hits, played }] }].
 *
 * `holes` = number of holes actually played (18 for a complete round).
 */
export function normalizeRound(input, index = 0) {
  if (typeof input === 'number') {
    return { id: String(index), date: null, score: input, holes: HOLE_COUNT }
  }
  if (!input || typeof input !== 'object') return null

  const date = toDate(input.date ?? input.createdAt)
  let score = Number(input.score ?? input.hits ?? input.caclHits)
  let holes = typeof input.holes === 'number' ? input.holes : null

  const legacy = Array.isArray(input.playedGame) ? input.playedGame[0] : null
  const track = legacy && Array.isArray(legacy.track) ? legacy.track : null
  if (track) {
    const played = track.filter((t) => t && (t.played === true || (t.played == null && Number(t.hits) > 0)))
    holes = played.length
    if (!Number.isFinite(score) || score <= 0) {
      score = played.reduce((s, t) => s + Number(t.hits), 0)
    }
  }
  if (holes == null) holes = HOLE_COUNT // no per-hole info: assume a full round
  if (!Number.isFinite(score)) return null
  return { id: input.id ?? String(index), date, score, holes }
}

/**
 * Returns the counted rounds (complete 18-hole rounds with a plausible score),
 * sorted chronologically (oldest first). Rounds without a date keep their input order.
 */
export function countedRounds(rounds, config = HANDICAP_CONFIG) {
  void config
  return (rounds || [])
    .map((r, i) => ({ r: normalizeRound(r, i), i }))
    .filter(({ r }) => r && r.holes >= HOLE_COUNT && r.score >= MIN_ROUND_SCORE && r.score <= MAX_ROUND_SCORE)
    .sort((a, b) => {
      const ta = a.r.date ? a.r.date.getTime() : null
      const tb = b.r.date ? b.r.date.getTime() : null
      if (ta != null && tb != null && ta !== tb) return ta - tb
      return a.i - b.i
    })
    .map(({ r }) => r)
}

/** Raw handicap from a chronological list of counted rounds (already filtered). */
function rawHandicap(counted, config) {
  const window = counted.slice(-config.windowSize)
  if (!window.length) return null
  const best = window
    .map((r) => r.score)
    .sort((a, b) => a - b)
    .slice(0, Math.max(1, Math.min(config.bestOf, window.length)))
  const avg = best.reduce((s, v) => s + v, 0) / best.length
  return { value: avg - config.referenceScore, windowSize: window.length, bestCount: best.length, bestAverage: avg }
}

/**
 * Computes the handicap after each counted round.
 * @returns {Array<{ id, date, score, handicap, provisional, countedRounds }>}
 */
export function handicapHistory(rounds, config = HANDICAP_CONFIG) {
  const cfg = { ...HANDICAP_CONFIG, ...config }
  const counted = countedRounds(rounds, cfg)
  const history = []
  let prev = null
  for (let i = 0; i < counted.length; i++) {
    const raw = rawHandicap(counted.slice(0, i + 1), cfg)
    let value = raw.value
    if (cfg.maxChangePerRound != null && prev != null) {
      value = clamp(value, prev - cfg.maxChangePerRound, prev + cfg.maxChangePerRound)
    }
    value = roundTo(clamp(value, cfg.minHandicap, cfg.maxHandicap), cfg.decimals)
    history.push({
      id: counted[i].id,
      date: counted[i].date,
      score: counted[i].score,
      handicap: value,
      provisional: i + 1 < cfg.minRounds,
      countedRounds: i + 1,
    })
    prev = value
  }
  return history
}

/**
 * Current handicap of a player.
 * @returns {{
 *   value: number|null,        // null if there are no counted rounds
 *   provisional: boolean,      // true while fewer than minRounds counted rounds
 *   countedRounds: number,
 *   roundsInWindow: number,
 *   bestCount: number,
 *   bestAverage: number|null,
 *   referenceScore: number,
 * }}
 */
export function computeHandicap(rounds, config = HANDICAP_CONFIG) {
  const cfg = { ...HANDICAP_CONFIG, ...config }
  const counted = countedRounds(rounds, cfg)
  const history = handicapHistory(rounds, cfg)
  const raw = rawHandicap(counted, cfg)
  const last = history.length ? history[history.length - 1] : null
  return {
    value: last ? last.handicap : null,
    provisional: counted.length < cfg.minRounds,
    countedRounds: counted.length,
    roundsInWindow: raw ? raw.windowSize : 0,
    bestCount: raw ? raw.bestCount : 0,
    bestAverage: raw ? roundTo(raw.bestAverage, 2) : null,
    referenceScore: cfg.referenceScore,
  }
}

/**
 * Parses a manually entered handicap (setup). Accepts "4", "4.5", "4,5", "-2".
 * Returns a number clamped to the configured range, or null if empty/invalid.
 */
export function parseManualHandicap(input, config = HANDICAP_CONFIG) {
  if (input == null) return null
  const s = String(input).trim().replace(',', '.')
  if (!s || !/^-?\d+(\.\d+)?$/.test(s)) return null
  const v = Number(s)
  if (!Number.isFinite(v)) return null
  return roundTo(clamp(v, config.minHandicap, config.maxHandicap), config.decimals)
}

/** Net score = gross − handicap. Without a handicap the gross score is returned. */
export function netScore(gross, handicap, decimals = 1) {
  if (typeof handicap !== 'number' || !Number.isFinite(handicap)) return gross
  return roundTo(gross - handicap, decimals)
}

/** "4.5", "-2.0", "0.0" – or "–" if there is no handicap. */
export function formatHandicap(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '–'
  const s = Math.abs(value).toFixed(1)
  return value < 0 ? `−${s}` : s
}

/** Score with at most one decimal, Swiss style: "42" or "37.5". */
export function formatScore(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '–'
  return Number.isInteger(value) ? String(value) : value.toFixed(1)
}

/**
 * Ranks players for the Brutto / Netto toggle.
 * entries: [{ id, name, gross, handicap: number|null, ... }]
 * mode: 'gross' | 'net'
 * In net mode players without a handicap are ranked by their gross score and
 * flagged with `hasHandicap: false`.
 * Returns entries with { result, rank, hasHandicap, net } sorted best first,
 * with shared ranks for ties.
 */
export function rankPlayers(entries, mode = 'gross') {
  const list = entries.map((e) => {
    const hasHandicap = typeof e.handicap === 'number' && Number.isFinite(e.handicap)
    const net = hasHandicap ? netScore(e.gross, e.handicap) : null
    const result = mode === 'net' && hasHandicap ? net : e.gross
    return { ...e, hasHandicap, net, result }
  })
  list.sort((a, b) => a.result - b.result || a.gross - b.gross)
  let rank = 0
  return list.map((entry, i) => {
    if (i === 0 || entry.result !== list[i - 1].result) rank = i + 1
    return { ...entry, rank }
  })
}
