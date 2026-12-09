// Head-to-head comparison («Direktvergleich») – pure logic, no Firebase / Vue imports.
//
// Privacy: the opponent is always taken from their opt-in publicStats/{uid} doc (aggregates only,
// club display name only). My own side comes from my own publicStats doc when I opted in, otherwise
// from my own saved rounds (playedGames of the logged-in user, never another user's).
import { HOLE_COUNT } from './constants'

const num = (v) => {
  if (v == null || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}
const round1 = (n) => (n == null ? null : Math.round(n * 10) / 10)

/** Members that may be compared: opted in (publicStats exists) with a club display name and ≥ 1 round. */
export function comparableMembers(club, myUid) {
  return (club || [])
    .filter((m) => m && m.uid && m.uid !== myUid && typeof m.displayName === 'string' && m.displayName.trim() && Number(m.rounds) > 0)
    .map((m) => ({ uid: m.uid, displayName: m.displayName.trim().slice(0, 30), rounds: Number(m.rounds) || 0, avg: num(m.avg) }))
    .sort((a, b) => a.displayName.localeCompare(b.displayName, 'de', { sensitivity: 'base' }))
}

function holeList(arr) {
  return Array.from({ length: HOLE_COUNT }, (_, i) => {
    const v = num(arr?.[i])
    return v == null ? null : round1(v)
  })
}

/** One side of the comparison, from a publicStats-shaped object. `handicap` is optional (own side only). */
export function sideFromPublic(doc, { name, handicap = null } = {}) {
  return {
    name: String(name || doc?.displayName || 'Mitglied').trim().slice(0, 30) || 'Mitglied',
    rounds: num(doc?.rounds) ?? 0,
    avg: round1(num(doc?.avg)),
    best: num(doc?.best),
    aces: num(doc?.aces) ?? 0,
    handicap: num(handicap),
    holeAvg: holeList(doc?.holeAvg),
  }
}

/** My side from my own computed statistics (computeStats), when I am not in the club ranking. */
export function sideFromOwnStats(stats, { name = 'Du', handicap = null } = {}) {
  return sideFromPublic(
    { rounds: stats?.rounds, avg: stats?.avg, best: stats?.best, aces: stats?.aces, holeAvg: stats?.holeAvg },
    { name, handicap },
  )
}

/**
 * -1 = a better, 1 = b better, 0 = tie, null = not comparable.
 * `lower`: true when a smaller value is better (strokes, handicap).
 */
export function compareValues(a, b, lower = true) {
  if (a == null || b == null) return null
  if (a === b) return 0
  const aBetter = lower ? a < b : a > b
  return aBetter ? -1 : 1
}
const winnerOf = (c) => (c == null ? null : c < 0 ? 'me' : c > 0 ? 'them' : 'tie')

const METRICS = [
  { key: 'rounds', label: 'Runden', lower: false, neutral: true }, // more rounds is not "better"
  { key: 'avg', label: 'Ø Schläge', lower: true },
  { key: 'best', label: 'Beste Runde', lower: true },
  { key: 'aces', label: 'Asse', lower: false },
  { key: 'handicap', label: 'Handicap', lower: true },
]

/** Formats a difference with sign, one decimal at most. */
export function diffText(me, them) {
  if (me == null || them == null) return '–'
  const d = Math.round((me - them) * 10) / 10
  return d === 0 ? '±0' : d > 0 ? `+${d}` : `${d}`
}

/** Full comparison: metric rows, 18 hole rows and a short German summary. */
export function compareSides(me, them) {
  const metrics = METRICS.map((m) => {
    const c = m.neutral ? null : compareValues(me[m.key], them[m.key], m.lower)
    return { ...m, me: me[m.key] ?? null, them: them[m.key] ?? null, winner: winnerOf(c) }
  })

  const holes = []
  let meBetter = 0
  let themBetter = 0
  let ties = 0
  for (let i = 0; i < HOLE_COUNT; i++) {
    const a = me.holeAvg[i]
    const b = them.holeAvg[i]
    const w = winnerOf(compareValues(a, b, true))
    if (w === 'me') meBetter++
    else if (w === 'them') themBetter++
    else if (w === 'tie') ties++
    holes.push({ hole: i + 1, me: a, them: b, winner: w, diff: diffText(a, b) })
  }
  const comparable = meBetter + themBetter + ties
  return {
    metrics,
    holes,
    meBetter,
    themBetter,
    ties,
    comparable,
    summary: summaryText({ meBetter, themBetter, ties, comparable, name: them.name }),
  }
}

export function summaryText({ meBetter, themBetter, ties, comparable, name }) {
  if (!comparable) return 'Noch keine vergleichbaren Bahn-Schnitte.'
  const von = `von ${comparable} ${comparable === 1 ? 'Bahn' : 'Bahnen'}`
  const tieTxt = ties ? ` Auf ${ties} ${ties === 1 ? 'Bahn liegt' : 'Bahnen liegt'} ihr gleichauf.` : ''
  if (meBetter > themBetter) return `Du bist auf ${meBetter} ${von} besser.${tieTxt}`
  if (themBetter > meBetter) return `${name} ist auf ${themBetter} ${von} besser.${tieTxt}`
  if (meBetter === 0) return `Auf ${comparable === 1 ? 'der Bahn' : `allen ${comparable} Bahnen`} liegt ihr gleichauf.`
  return `Kopf an Kopf: Ihr seid auf je ${meBetter} ${von} besser.${tieTxt}`
}

/** Which source my side uses: 'public' (my publicStats doc), 'own' (my saved rounds) or 'none'. */
export function mySource(club, myUid, ownRounds) {
  if ((club || []).some((m) => m.uid === myUid && m.displayName && Number(m.rounds) > 0)) return 'public'
  if (Number(ownRounds) > 0) return 'own'
  return 'none'
}
