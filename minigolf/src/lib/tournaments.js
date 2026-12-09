// Club tournaments (MBM-4).
//
// Firestore layout (self-contained, does not touch users/ or playedGames/):
//   roles/{uid}                                  – { role: 'admin'|'turnierleiter' } (see lib/roles.js)
//   tournaments/{tid}                            – name, description, startAt, endAt, countedRounds,
//                                                  status, seasonId?, createdBy, createdAt, updatedAt
//   tournaments/{tid}/participants/{uid}         – uid, displayName, joinedAt
//   tournaments/{tid}/entries/{entryId}          – uid, displayName, hits[18], total, aces,
//                                                  playedAt, source, sourceGameId, createdAt,
//                                                  status, markerUid, markerName, flags[],
//                                                  handicap?, holeTimes?, startedAt?, finishedAt?
//                                                  (+ markedAt / reviewNote / reviewedBy / reviewedAt)
//
// Pure helpers (leaderboard, validation) are exported separately from the Firestore
// calls so they can be unit-tested and reused (e.g. by the handicap feature).
import { HOLE_COUNT, MAX_HITS } from './constants'
import { assertOnline } from './offline'

export const STATUS = {
  planned: 'geplant',
  open: 'offen',
  closed: 'abgeschlossen',
}
export const STATUS_LABELS = {
  geplant: 'Geplant',
  offen: 'Offen',
  abgeschlossen: 'Abgeschlossen',
}

// ---------------------------------------------------------------- entry status / anti-cheat

/**
 * Entry lifecycle (enforced in firestore.rules):
 *   pending_marker --(Zähler bestätigt, keine Flags)--> confirmed
 *   pending_marker --(Zähler bestätigt, Flags)--------> review --(Turnierleiter/Admin)--> confirmed | rejected
 *   pending_marker --(Zähler lehnt ab)----------------> rejected
 * Only 'confirmed' entries count on the leaderboard.
 */
export const ENTRY = {
  pending: 'pending_marker',
  confirmed: 'confirmed',
  review: 'review',
  rejected: 'rejected',
}
export const ENTRY_LABELS = {
  pending_marker: 'Wartet auf Zähler',
  confirmed: 'Bestätigt',
  review: 'In Prüfung',
  rejected: 'Abgelehnt',
}

// Plausibility thresholds (soft checks, computed on the device).
export const PLAUSIBILITY = Object.freeze({
  minRoundMinutes: 8, // 18 holes in less than this => too fast
  betterThanAvg: 8, // more than this many strokes better than the recent average
  historyRounds: 5, // size of the "recent rounds" average
  maxAces: 5, // this many 1er (or more) is suspicious
})
export const FLAG_LABELS = {
  zu_schnell: 'Runde auffällig schnell gespielt',
  weit_unter_schnitt: 'Deutlich besser als der eigene Schnitt',
  erste_runde: 'Erste gespeicherte Runde (kein Vergleich möglich)',
  viele_asse: 'Auffällig viele 1er',
  nachtraeglich_geaendert: 'Resultat nach Spielende geändert',
}
export const FLAG_KEYS = Object.keys(FLAG_LABELS)

/**
 * Automatic plausibility check. Returns an array of flag keys (empty = unremarkable).
 * Computed client-side => a soft check only, not tamper-proof.
 *   hits, total, aces        the round
 *   startedAt, finishedAt    ms timestamps (only Turniermodus), optional
 *   edited                   true if scores were changed after the game was complete
 *   history                  totals of the player's other saved rounds, newest first
 *   handicap                 own handicap (number) or null
 */
export function computeFlags({ total, aces, startedAt, finishedAt, edited, history = [], handicap = null }) {
  const flags = []
  if (startedAt && finishedAt && (finishedAt - startedAt) / 60000 < PLAUSIBILITY.minRoundMinutes) {
    flags.push('zu_schnell')
  }
  const recent = history.slice(0, PLAUSIBILITY.historyRounds)
  if (!recent.length) {
    flags.push('erste_runde')
  } else {
    const avg = recent.reduce((s, v) => s + v, 0) / recent.length
    const byHandicap = typeof handicap === 'number' && 36 + handicap - total > PLAUSIBILITY.betterThanAvg
    if (avg - total > PLAUSIBILITY.betterThanAvg || byHandicap) {
      flags.push('weit_unter_schnitt')
    }
  }
  if (aces >= PLAUSIBILITY.maxAces) flags.push('viele_asse')
  if (edited) flags.push('nachtraeglich_geaendert')
  return flags
}

// ---------------------------------------------------------------- dates

/** 'YYYY-MM-DD' -> Date at local 00:00:00.000 */
export function dayStart(isoDay) {
  const [y, m, d] = isoDay.split('-').map(Number)
  return new Date(y, m - 1, d, 0, 0, 0, 0)
}
/** 'YYYY-MM-DD' -> Date at local 23:59:59.999 */
export function dayEnd(isoDay) {
  const [y, m, d] = isoDay.split('-').map(Number)
  return new Date(y, m - 1, d, 23, 59, 59, 999)
}
/** Date -> 'YYYY-MM-DD' (local) */
export function toIsoDay(date) {
  if (!date) return ''
  const d = date instanceof Date ? date : new Date(date)
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}
export function toDate(v) {
  if (!v) return null
  if (v instanceof Date) return v
  if (typeof v.toDate === 'function') return v.toDate()
  if (typeof v.seconds === 'number') return new Date(v.seconds * 1000)
  const d = new Date(v)
  return Number.isNaN(d.getTime()) ? null : d
}
const fmt = new Intl.DateTimeFormat('de-CH', { day: '2-digit', month: '2-digit', year: 'numeric' })
export function formatDay(v) {
  const d = toDate(v)
  return d ? fmt.format(d) : '–'
}
export function formatRange(t) {
  return `${formatDay(t.startAt)} – ${formatDay(t.endAt)}`
}
export function inWindow(t, date) {
  const d = toDate(date)
  const s = toDate(t.startAt)
  const e = toDate(t.endAt)
  return Boolean(d && s && e && d >= s && d <= e)
}
/** A tournament accepts rounds when its status is "offen" and today is within the window. */
export function acceptsRounds(t, now = new Date()) {
  return t?.status === STATUS.open && inWindow(t, now)
}

export function countedLabel(n) {
  return n > 0 ? `Beste ${n} Runde${n === 1 ? '' : 'n'} zählen` : 'Alle Runden zählen'
}

// ---------------------------------------------------------------- rounds

/** Validates an 18-hole scorecard. Returns an error string or ''. */
export function validateHits(hits) {
  if (!Array.isArray(hits) || hits.length !== HOLE_COUNT) return 'Die Runde muss genau 18 Bahnen haben.'
  for (let i = 0; i < hits.length; i++) {
    const v = hits[i]
    if (!Number.isInteger(v) || v < 1 || v > MAX_HITS) return `Bahn ${i + 1} ist nicht (gültig) eingetragen.`
  }
  return ''
}

export function roundStats(hits) {
  return {
    total: hits.reduce((s, v) => s + v, 0),
    aces: hits.filter((v) => v === 1).length,
  }
}

/**
 * Turns a saved game (playedGames/{uid}/{uid}/{doc}) into a tournament candidate.
 * Old docs store playedGame[0].track[] with { hits, played }.
 */
export function roundFromSavedGame(docId, data) {
  const track = data?.playedGame?.[0]?.track || []
  const hits = Array.from({ length: HOLE_COUNT }, (_, h) =>
    track[h] && track[h].played ? Number(track[h].hits) || 0 : 0,
  )
  const playedAt = toDate(data?.createdAt)
  const error = validateHits(hits)
  return { id: docId, hits, playedAt, error, ...roundStats(hits) }
}

// ---------------------------------------------------------------- leaderboard

/**
 * Builds the ranked leaderboard. ONLY entries with status 'confirmed' count; pending / review /
 * rejected entries stay in `rounds` (shown greyed out) but never in the score.
 *
 * Rules:
 *  - countedRounds = N > 0 ("beste N"): each player's N lowest confirmed rounds count. Players
 *    who already have N rounds are ranked by the sum of those rounds; players with fewer
 *    rounds come after them, ranked by their average (marked as incomplete).
 *  - countedRounds = 0 ("alle"): every confirmed round counts and players are ranked by the
 *    average (so playing more often is not penalised); the total is shown as well.
 *  - Ties: lower best single round wins, then more aces (1er) in the counted rounds.
 *    Still equal => shared rank.
 *
 * Handicap (MBM-6): every entry carries the submitter's own handicap at submit time
 * (`entry.handicap`, read from their own rounds via useHandicap - other users' rounds are
 * private). Rows get `net` / `netAvg` = counted score minus handicap per counted round, and
 * `hasHandicap`. Ranking stays on gross unless `options.rankBy === 'net'` (missing handicap = 0).
 */
export function buildLeaderboard(entries, tournament, options = {}) {
  const n = Number(tournament?.countedRounds) || 0
  const useNet = options.rankBy === 'net'
  const byUid = new Map()
  for (const e of entries) {
    if (!byUid.has(e.uid)) byUid.set(e.uid, { uid: e.uid, displayName: e.displayName, rounds: [] })
    const row = byUid.get(e.uid)
    row.rounds.push(e)
    if (e.displayName) row.displayName = e.displayName
  }
  for (const p of options.participants || []) {
    if (!byUid.has(p.uid)) byUid.set(p.uid, { uid: p.uid, displayName: p.displayName, rounds: [] })
    else if (p.displayName) byUid.get(p.uid).displayName = p.displayName
  }

  const rows = [...byUid.values()].map((row) => {
    const confirmed = row.rounds.filter((r) => (r.status ?? ENTRY.confirmed) === ENTRY.confirmed)
    const sorted = [...confirmed].sort((a, b) => a.total - b.total || b.aces - a.aces)
    const counted = n > 0 ? sorted.slice(0, n) : sorted
    const countedIds = new Set(counted.map((r) => r.id))
    const total = counted.reduce((s, r) => s + r.total, 0)
    const aces = counted.reduce((s, r) => s + (r.aces || 0), 0)
    const avg = counted.length ? total / counted.length : null
    const complete = n > 0 ? counted.length >= n : counted.length > 0
    const hcpSum = counted.reduce((s, r) => s + (typeof r.handicap === 'number' ? r.handicap : 0), 0)
    const hasHandicap = counted.some((r) => typeof r.handicap === 'number')
    const out = {
      uid: row.uid,
      displayName: row.displayName || 'Mitglied',
      rounds: row.rounds,
      roundCount: row.rounds.length,
      pendingCount: row.rounds.filter((r) => r.status === ENTRY.pending || r.status === ENTRY.review).length,
      countedCount: counted.length,
      countedIds,
      total,
      avg,
      aces,
      best: sorted.length ? sorted[0].total : null,
      complete,
      hasHandicap,
      net: counted.length ? total - hcpSum : null,
      netAvg: counted.length ? (total - hcpSum) / counted.length : null,
    }
    if (!hasHandicap && !useNet) {
      out.net = null
      out.netAvg = null
    }
    return out
  })

  const primary = (r) => {
    if (!r.countedCount) return Infinity
    if (n > 0 && r.complete) return useNet ? r.net : r.total
    return useNet ? r.netAvg : r.avg
  }
  const group = (r) => (!r.countedCount ? 2 : n > 0 && !r.complete ? 1 : 0)
  const cmp = (a, b) =>
    group(a) - group(b) ||
    primary(a) - primary(b) ||
    (a.best ?? Infinity) - (b.best ?? Infinity) ||
    b.aces - a.aces
  rows.sort((a, b) => cmp(a, b) || a.displayName.localeCompare(b.displayName, 'de-CH'))

  let rank = 0
  return rows.map((r, i) => {
    if (i === 0 || cmp(r, rows[i - 1]) !== 0) rank = i + 1
    const showAvg = n === 0 || !r.complete
    const base = useNet ? (showAvg ? r.netAvg : r.net) : showAvg ? r.avg : r.total
    return {
      ...r,
      rank,
      score: r.countedCount ? (showAvg ? Math.round(base * 10) / 10 : base) : null,
      scoreIsAvg: showAvg,
      scoreIsNet: useNet,
    }
  })
}

// ---------------------------------------------------------------- Firestore

async function fs() {
  const [{ db }, f] = await Promise.all([import('./firebaseDb'), import('firebase/firestore')])
  return { db, ...f }
}

function mapTournament(d) {
  return { id: d.id, ...d.data() }
}

export async function listTournaments() {
  const { db, collection, getDocs } = await fs()
  const snap = await getDocs(collection(db, 'tournaments'))
  const order = { offen: 0, geplant: 1, abgeschlossen: 2 }
  return snap.docs
    .map(mapTournament)
    .sort(
      (a, b) =>
        (order[a.status] ?? 3) - (order[b.status] ?? 3) ||
        (toDate(b.startAt)?.getTime() || 0) - (toDate(a.startAt)?.getTime() || 0),
    )
}

export async function getTournament(id) {
  const { db, doc, getDoc } = await fs()
  const snap = await getDoc(doc(db, 'tournaments', id))
  return snap.exists() ? mapTournament(snap) : null
}

export function validateTournament(form) {
  if (!form.name || !form.name.trim()) return 'Bitte einen Namen eingeben.'
  if (form.name.trim().length > 80) return 'Der Name ist zu lang (max. 80 Zeichen).'
  if ((form.description || '').length > 1000) return 'Die Beschreibung ist zu lang (max. 1000 Zeichen).'
  if (!form.startDate || !form.endDate) return 'Bitte Start- und Enddatum wählen.'
  if (dayEnd(form.endDate) < dayStart(form.startDate)) return 'Das Enddatum liegt vor dem Startdatum.'
  const n = Number(form.countedRounds)
  if (!Number.isInteger(n) || n < 0 || n > 20) return 'Gezählte Runden: 0 (alle) bis 20.'
  if (!Object.values(STATUS).includes(form.status)) return 'Ungültiger Status.'
  return ''
}

export async function saveTournament(id, form, uid) {
  assertOnline()
  const { db, doc, collection, addDoc, updateDoc, serverTimestamp, Timestamp } = await fs()
  const data = {
    name: form.name.trim(),
    description: (form.description || '').trim(),
    startAt: Timestamp.fromDate(dayStart(form.startDate)),
    endAt: Timestamp.fromDate(dayEnd(form.endDate)),
    countedRounds: Number(form.countedRounds),
    status: form.status,
    seasonId: form.seasonId || null, // season / Jahreswertung (see lib/season.js), organizers only
    updatedAt: serverTimestamp(),
  }
  if (id) {
    await updateDoc(doc(db, 'tournaments', id), data)
    return id
  }
  const ref = await addDoc(collection(db, 'tournaments'), {
    ...data,
    createdBy: uid,
    createdAt: serverTimestamp(),
  })
  return ref.id
}

export async function setTournamentStatus(id, status) {
  assertOnline()
  const { db, doc, updateDoc, serverTimestamp } = await fs()
  await updateDoc(doc(db, 'tournaments', id), { status, updatedAt: serverTimestamp() })
}

/** Live listeners. Each returns an unsubscribe function (Promise<fn>). */
export async function watchTournament(id, cb, onError) {
  const { db, doc, onSnapshot } = await fs()
  return onSnapshot(doc(db, 'tournaments', id), (s) => cb(s.exists() ? mapTournament(s) : null), onError)
}
export async function watchEntries(id, cb, onError) {
  const { db, collection, onSnapshot } = await fs()
  return onSnapshot(
    collection(db, 'tournaments', id, 'entries'),
    (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
    onError,
  )
}
export async function watchParticipants(id, cb, onError) {
  const { db, collection, onSnapshot } = await fs()
  return onSnapshot(
    collection(db, 'tournaments', id, 'participants'),
    (snap) => cb(snap.docs.map((d) => ({ uid: d.id, ...d.data() }))),
    onError,
  )
}

/** Suggested display name from users/{uid} (firstname + lastname initial). */
export async function suggestDisplayName(uid, email) {
  try {
    const { db, doc, getDoc } = await fs()
    const snap = await getDoc(doc(db, 'users', uid))
    const u = snap.exists() ? snap.data() : null
    if (u && u.firstname) return [u.firstname, u.lastname].filter(Boolean).join(' ').trim()
  } catch {
    /* ignore */
  }
  return (email || '').split('@')[0] || 'Mitglied'
}

export async function joinTournament(id, uid, displayName) {
  assertOnline()
  const { db, doc, setDoc, serverTimestamp } = await fs()
  await setDoc(doc(db, 'tournaments', id, 'participants', uid), {
    uid,
    displayName: displayName.trim().slice(0, 40),
    joinedAt: serverTimestamp(),
  })
}
export async function leaveTournament(id, uid) {
  assertOnline()
  const { db, doc, deleteDoc } = await fs()
  await deleteDoc(doc(db, 'tournaments', id, 'participants', uid))
}

/** The user's saved rounds (playedGames/{uid}/{uid}) as tournament candidates. */
export async function loadSavedRounds(uid) {
  const { db, collection, getDocs } = await fs()
  const snap = await getDocs(collection(db, 'playedGames', uid, uid))
  return snap.docs
    .map((d) => roundFromSavedGame(d.id, d.data()))
    .sort((a, b) => (b.playedAt?.getTime() || 0) - (a.playedAt?.getTime() || 0))
}

/**
 * Submits a round for a tournament. The entry starts as 'pending_marker': the chosen marker
 * (Zähler, another participant) must confirm it before it counts.
 * source = 'turniermodus' (played now, playedAt = server time) or 'gespeichert' (saved round;
 * playedAt = its save date, must be inside the window). The entry id is derived from the source
 * so the same round can't be submitted twice.
 * `flags` come from computeFlags() (soft, client-side plausibility check).
 */
export async function submitRound(tournament, round) {
  assertOnline()
  const { uid, displayName, hits, source, sourceGameId, playedAt, marker, flags = [], handicap = null } = round
  const err = validateHits(hits)
  if (err) throw new Error(err)
  if (!marker || !marker.uid) throw new Error('Bitte einen Zähler wählen.')
  if (marker.uid === uid) throw new Error('Du kannst dich nicht selbst bestätigen.')
  if (tournament.status !== STATUS.open) throw new Error('Dieses Turnier nimmt keine Runden an.')
  if (source === 'gespeichert') {
    if (!inWindow(tournament, playedAt)) throw new Error('Diese Runde liegt nicht im Turnierzeitraum.')
  } else if (!inWindow(tournament, new Date())) {
    throw new Error('Das Turnier läuft heute nicht.')
  }
  const { db, doc, getDoc, setDoc, serverTimestamp, Timestamp } = await fs()
  const entryId = `${uid}_${source === 'gespeichert' ? 'g' : 't'}_${sourceGameId}`
  const ref = doc(db, 'tournaments', tournament.id, 'entries', entryId)
  if ((await getDoc(ref)).exists()) throw new Error('Diese Runde wurde bereits eingereicht.')
  const { total, aces } = roundStats(hits)
  const data = {
    uid,
    displayName: (displayName || 'Mitglied').slice(0, 40),
    hits,
    total,
    aces,
    source,
    sourceGameId: String(sourceGameId),
    playedAt: source === 'gespeichert' ? Timestamp.fromDate(toDate(playedAt)) : serverTimestamp(),
    createdAt: serverTimestamp(),
    status: ENTRY.pending,
    markerUid: marker.uid,
    markerName: (marker.displayName || 'Mitglied').slice(0, 40),
    flags: flags.filter((f) => FLAG_KEYS.includes(f)),
  }
  if (typeof handicap === 'number' && Number.isFinite(handicap)) data.handicap = handicap
  if (round.holeTimes && round.holeTimes.length) {
    data.holeTimes = round.holeTimes.slice(0, 18).map((v) => (typeof v === 'number' ? v : 0))
    if (round.startedAt) data.startedAt = round.startedAt
    if (round.finishedAt) data.finishedAt = round.finishedAt
  }
  await setDoc(ref, data)
  return entryId
}

/**
 * Marker (Zähler) decision. Confirming moves the entry to 'confirmed', or to 'review' if the
 * plausibility check flagged it. Rejecting moves it to 'rejected'. Only `status`/`markedAt` change.
 */
export async function markerDecision(tournamentId, entry, approve) {
  assertOnline()
  const { db, doc, updateDoc, serverTimestamp } = await fs()
  const status = !approve ? ENTRY.rejected : entry.flags && entry.flags.length ? ENTRY.review : ENTRY.confirmed
  await updateDoc(doc(db, 'tournaments', tournamentId, 'entries', entry.id), {
    status,
    markedAt: serverTimestamp(),
  })
  return status
}

/**
 * May `reviewerUid` resolve this 'review' entry? The rules never let anybody approve or reject
 * their OWN round (a Turnierleiter/admin who played needs another Turnierleiter/admin).
 */
export function canResolveReview(entry, reviewerUid) {
  return !!entry && entry.status === ENTRY.review && !!reviewerUid && entry.uid !== reviewerUid
}

/** Turnierleiter / admin resolves an entry in 'review'. */
export async function resolveReview(tournamentId, entryId, approve, reviewerUid, note = '', entry = null) {
  if (entry && !canResolveReview(entry, reviewerUid)) {
    throw new Error('Die eigene Runde kann nicht selbst freigegeben werden. Das muss eine andere Turnierleitung (Admin/Turnierleiter) tun.')
  }
  assertOnline()
  const { db, doc, updateDoc, serverTimestamp } = await fs()
  const data = {
    status: approve ? ENTRY.confirmed : ENTRY.rejected,
    reviewedBy: reviewerUid,
    reviewedAt: serverTimestamp(),
  }
  if (note.trim()) data.reviewNote = note.trim().slice(0, 300)
  await updateDoc(doc(db, 'tournaments', tournamentId, 'entries', entryId), data)
}

export async function removeEntry(tournamentId, entryId) {
  assertOnline()
  const { db, doc, deleteDoc } = await fs()
  await deleteDoc(doc(db, 'tournaments', tournamentId, 'entries', entryId))
}

/**
 * Totals of a player's other valid saved rounds (newest first) for the plausibility check.
 * `rounds` come from loadSavedRounds() (already sorted newest first).
 */
export function historyTotals(rounds, { before = null, excludeId = null } = {}) {
  return rounds
    .filter((r) => !r.error && r.id !== excludeId && (!before || !r.playedAt || r.playedAt < before))
    .map((r) => r.total)
}

/** One-time read of a tournament's participants. */
export async function listParticipants(id) {
  const { db, collection, getDocs } = await fs()
  const snap = await getDocs(collection(db, 'tournaments', id, 'participants'))
  return snap.docs.map((d) => ({ uid: d.id, ...d.data() }))
}
