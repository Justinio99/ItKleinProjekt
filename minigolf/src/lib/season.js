// Seasons & annual club ranking ("Saison & Jahreswertung", MBM-11).
//
// Firestore layout:
//   seasons/{sid}   – name, year, startAt, endAt, status ('aktiv' | 'abgeschlossen'),
//                     placement[] (points per rank), participation, bestOf (0 = all),
//                     createdBy, createdAt, updatedAt
//   tournaments/{tid}.seasonId – optional, set by Turnierleiter / admins (null = no season)
//
// Standings are computed on the device from the season's tournaments and their CONFIRMED
// entries (see standings below). Nothing is stored, so the table can never drift from the
// tournament results and nobody can write a forged table.
//
// Pure helpers (points, standings) are exported separately from the Firestore calls so they
// can be unit-tested.
import { assertOnline, readDocs, readDoc } from './offline'
import { ENTRY, buildLeaderboard, dayEnd, dayStart, toDate } from './tournaments'

export const SEASON_STATUS = {
  active: 'aktiv',
  closed: 'abgeschlossen',
}
export const SEASON_STATUS_LABELS = {
  aktiv: 'Laufend',
  abgeschlossen: 'Abgeschlossen',
}

/** All tunable parameters of the points scheme in one place (defaults for new seasons). */
export const SEASON_CONFIG = Object.freeze({
  /** Points for place 1, 2, 3, … Places beyond the list get 0 placement points. */
  placementPoints: Object.freeze([25, 20, 16, 13, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1]),
  /** Extra points for everybody with a counted (confirmed) result in a tournament. */
  participationPoints: 1,
  /** Only the best N tournament results count towards the season (0 = all tournaments). */
  bestOf: 0,
  /**
   * How tied places are paid:
   *   'average' – the points of all places the tie spans are shared (2nd+2nd => (20+16)/2 each)
   *   'same'    – everybody gets the points of the shared place (2nd+2nd => 20 each)
   */
  tieMode: 'average',
  /** Only 'abgeschlossen' tournaments award points (a running one is shown but not counted). */
  countOnlyClosed: true,
  /** Limits (mirrored in firestore.rules). */
  maxPlacements: 30,
  maxPoints: 1000,
  maxBestOf: 50,
})

const round2 = (n) => Math.round(n * 100) / 100

/** The scheme of a season doc, falling back to SEASON_CONFIG for missing / invalid fields. */
export function schemeOf(season) {
  const placement =
    Array.isArray(season?.placement) && season.placement.every((p) => Number.isFinite(p) && p >= 0)
      ? season.placement
      : [...SEASON_CONFIG.placementPoints]
  const participation = Number.isFinite(season?.participation) ? season.participation : SEASON_CONFIG.participationPoints
  const bestOf = Number.isInteger(season?.bestOf) && season.bestOf >= 0 ? season.bestOf : SEASON_CONFIG.bestOf
  return { placement, participation, bestOf, tieMode: season?.tieMode || SEASON_CONFIG.tieMode }
}

/**
 * Placement points for a rank. `tied` = how many players share this rank.
 *   average: mean of the points of the places rank … rank+tied-1
 *   same:    points of the shared place for everybody
 */
export function placementPoints(rank, tied = 1, scheme = schemeOf(null)) {
  const pts = scheme.placement
  const at = (place) => pts[place - 1] ?? 0
  if (!(rank >= 1)) return 0
  if (scheme.tieMode === 'same' || tied <= 1) return at(rank)
  let sum = 0
  for (let p = rank; p < rank + tied; p++) sum += at(p)
  return round2(sum / tied)
}

/** Season points for one tournament result (placement + participation). */
export function tournamentPoints(rank, tied, scheme) {
  return round2(placementPoints(rank, tied, scheme) + scheme.participation)
}

/** Does a tournament award points yet? */
export function tournamentCounts(t, { countOnlyClosed = SEASON_CONFIG.countOnlyClosed } = {}) {
  return !countOnlyClosed || t?.status === 'abgeschlossen'
}

/**
 * Season standings.
 *   season        season doc (scheme fields)
 *   tournaments   the season's tournament docs [{ id, name, startAt, countedRounds, status }]
 *   entriesByTid  { [tournamentId]: entry[] }   (non-confirmed entries are ignored)
 *   options       { includeOpen }  also count tournaments that are not closed yet (provisional)
 *
 * Per tournament the placement comes from buildLeaderboard() (ties share a rank), points =
 * placement points + participation points. Per player the best N results count (N = 0: all).
 * Ranking: points, then wins, then best placement; still equal => shared rank.
 *
 * Returns { rows, tournaments } where tournaments[] = { id, name, startAt, status, counted,
 * players } (counted = awards points) and each row has:
 *   rank, uid, displayName, points, played, wins, bestPlace, droppedCount,
 *   results[] = { tid, name, startAt, place, tied, points, counted (in best N), score, scoreIsAvg }
 */
export function computeStandings({ season, tournaments, entriesByTid = {}, options = {} }) {
  const scheme = schemeOf(season)
  const countOnlyClosed = options.includeOpen ? false : SEASON_CONFIG.countOnlyClosed
  const ordered = [...(tournaments || [])].sort(
    (a, b) => (toDate(a.startAt)?.getTime() || 0) - (toDate(b.startAt)?.getTime() || 0) || a.name.localeCompare(b.name, 'de-CH'),
  )

  const players = new Map()
  const tInfo = []
  for (const t of ordered) {
    const counted = tournamentCounts(t, { countOnlyClosed })
    const confirmed = (entriesByTid[t.id] || []).filter((e) => (e.status ?? ENTRY.confirmed) === ENTRY.confirmed)
    const board = counted ? buildLeaderboard(confirmed, t).filter((r) => r.countedCount > 0) : []
    const sizeOfRank = new Map()
    for (const r of board) sizeOfRank.set(r.rank, (sizeOfRank.get(r.rank) || 0) + 1)
    tInfo.push({ id: t.id, name: t.name, startAt: t.startAt, status: t.status, counted, players: board.length })
    for (const r of board) {
      const tied = sizeOfRank.get(r.rank)
      if (!players.has(r.uid)) players.set(r.uid, { uid: r.uid, displayName: r.displayName, results: [] })
      const p = players.get(r.uid)
      p.displayName = r.displayName || p.displayName
      p.results.push({
        tid: t.id,
        name: t.name,
        startAt: t.startAt,
        place: r.rank,
        tied,
        points: tournamentPoints(r.rank, tied, scheme),
        counted: true,
        score: r.score,
        scoreIsAvg: r.scoreIsAvg,
      })
    }
  }

  const rows = [...players.values()].map((p) => {
    // best N results count; equal points => the earlier tournament counts (stable, deterministic)
    const ranked = [...p.results].sort((a, b) => b.points - a.points)
    const keep = scheme.bestOf > 0 ? new Set(ranked.slice(0, scheme.bestOf).map((r) => r.tid)) : null
    const results = p.results.map((r) => ({ ...r, counted: keep ? keep.has(r.tid) : true }))
    return {
      uid: p.uid,
      displayName: p.displayName || 'Mitglied',
      results,
      points: round2(results.filter((r) => r.counted).reduce((s, r) => s + r.points, 0)),
      played: results.length,
      wins: results.filter((r) => r.place === 1).length,
      bestPlace: Math.min(...results.map((r) => r.place)),
      droppedCount: results.filter((r) => !r.counted).length,
    }
  })

  const cmp = (a, b) => b.points - a.points || b.wins - a.wins || a.bestPlace - b.bestPlace
  rows.sort((a, b) => cmp(a, b) || a.displayName.localeCompare(b.displayName, 'de-CH'))
  let rank = 0
  const out = rows.map((r, i) => {
    if (i === 0 || cmp(r, rows[i - 1]) !== 0) rank = i + 1
    return { ...r, rank }
  })
  return { rows: out, tournaments: tInfo, scheme }
}

// ---------------------------------------------------------------- forms

/** Points list "25, 20, 16" -> [25, 20, 16]; throws nothing, returns null when invalid. */
export function parsePlacement(text) {
  const parts = String(text ?? '')
    .split(/[\s,;]+/)
    .filter(Boolean)
  if (!parts.length || parts.length > SEASON_CONFIG.maxPlacements) return null
  const nums = parts.map((p) => Number(p))
  if (nums.some((n) => !Number.isFinite(n) || n < 0 || n > SEASON_CONFIG.maxPoints)) return null
  return nums
}

export function defaultSeasonForm(year = new Date().getFullYear()) {
  return {
    name: `Saison ${year}`,
    year,
    startDate: `${year}-01-01`,
    endDate: `${year}-12-31`,
    status: SEASON_STATUS.active,
    placement: SEASON_CONFIG.placementPoints.join(', '),
    participation: SEASON_CONFIG.participationPoints,
    bestOf: SEASON_CONFIG.bestOf,
  }
}

export function validateSeason(form) {
  if (!form.name || !form.name.trim()) return 'Bitte einen Namen eingeben.'
  if (form.name.trim().length > 60) return 'Der Name ist zu lang (max. 60 Zeichen).'
  const y = Number(form.year)
  if (!Number.isInteger(y) || y < 2000 || y > 2100) return 'Bitte ein gültiges Jahr eingeben.'
  if (!form.startDate || !form.endDate) return 'Bitte Start- und Enddatum wählen.'
  if (dayEnd(form.endDate) < dayStart(form.startDate)) return 'Das Enddatum liegt vor dem Startdatum.'
  if (!parsePlacement(form.placement)) {
    return `Punkte pro Platz: Zahlen von 0 bis ${SEASON_CONFIG.maxPoints}, durch Komma getrennt (max. ${SEASON_CONFIG.maxPlacements} Plätze).`
  }
  const part = Number(form.participation)
  if (!Number.isInteger(part) || part < 0 || part > SEASON_CONFIG.maxPoints) return 'Teilnahmepunkte: ganze Zahl ab 0.'
  const n = Number(form.bestOf)
  if (!Number.isInteger(n) || n < 0 || n > SEASON_CONFIG.maxBestOf) return 'Gezählte Turniere: 0 (alle) bis ' + SEASON_CONFIG.maxBestOf + '.'
  if (!Object.values(SEASON_STATUS).includes(form.status)) return 'Ungültiger Status.'
  return ''
}

export function schemeLabel(season) {
  const s = schemeOf(season)
  const top = s.placement.slice(0, 3).join('-')
  const parts = [`Plätze ${top}${s.placement.length > 3 ? '…' : ''}`]
  if (s.participation) parts.push(`+${s.participation} Teilnahme`)
  parts.push(s.bestOf > 0 ? `beste ${s.bestOf} Turniere zählen` : 'alle Turniere zählen')
  return parts.join(' · ')
}

/** The season to show first: the newest active one, else the newest closed one. */
export function pickDefaultSeason(seasons) {
  const byYear = (a, b) => (b.year || 0) - (a.year || 0) || (toDate(b.startAt)?.getTime() || 0) - (toDate(a.startAt)?.getTime() || 0)
  const active = seasons.filter((s) => s.status === SEASON_STATUS.active).sort(byYear)
  if (active.length) return active[0]
  return [...seasons].sort(byYear)[0] || null
}

// ---------------------------------------------------------------- Firestore

async function fs() {
  const [{ db }, f] = await Promise.all([import('./firebaseDb'), import('firebase/firestore')])
  return { db, ...f }
}

export async function listSeasons() {
  const { db, collection } = await fs()
  const snap = await readDocs(collection(db, 'seasons')) // offline: local cache
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }))
}

export async function getSeason(id) {
  const { db, doc } = await fs()
  const snap = await readDoc(doc(db, 'seasons', id))
  return snap.exists() ? { id: snap.id, ...snap.data() } : null
}

export async function saveSeason(id, form, uid) {
  assertOnline()
  const { db, doc, collection, addDoc, updateDoc, serverTimestamp, Timestamp } = await fs()
  const data = {
    name: form.name.trim(),
    year: Number(form.year),
    startAt: Timestamp.fromDate(dayStart(form.startDate)),
    endAt: Timestamp.fromDate(dayEnd(form.endDate)),
    status: form.status,
    placement: parsePlacement(form.placement),
    participation: Number(form.participation),
    bestOf: Number(form.bestOf),
    updatedAt: serverTimestamp(),
  }
  if (id) {
    await updateDoc(doc(db, 'seasons', id), data)
    return id
  }
  const ref = await addDoc(collection(db, 'seasons'), { ...data, createdBy: uid, createdAt: serverTimestamp() })
  return ref.id
}

export async function setSeasonStatus(id, status) {
  assertOnline()
  const { db, doc, updateDoc, serverTimestamp } = await fs()
  await updateDoc(doc(db, 'seasons', id), { status, updatedAt: serverTimestamp() })
}

/** Loads a season's tournaments and their CONFIRMED entries (one query per tournament). */
export async function loadSeasonData(seasonId) {
  const { db, collection, query, where } = await fs()
  const tSnap = await readDocs(query(collection(db, 'tournaments'), where('seasonId', '==', seasonId)))
  const tournaments = tSnap.docs.map((d) => ({ id: d.id, ...d.data() }))
  const entriesByTid = {}
  await Promise.all(
    tournaments.map(async (t) => {
      const snap = await readDocs(
        query(collection(db, 'tournaments', t.id, 'entries'), where('status', '==', ENTRY.confirmed)),
      )
      entriesByTid[t.id] = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
    }),
  )
  return { tournaments, entriesByTid }
}
