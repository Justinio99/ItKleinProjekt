// Hole info ("Bahn-Infos"): pure helpers (no Firebase imports) + defaults.
//
// Firestore: holes/{1..18} = { number, title, tip, par|null, difficulty|null, photoUrl|null,
//   photoPath|null, updatedAt, updatedBy }  – public course info, only admins write.
// Club averages are NOT stored anywhere: they are aggregated client-side from the opt-in
// publicStats/{uid} docs (members only) and only shown with at least MIN_CLUB_MEMBERS
// contributors per hole, so a single member's numbers can never be read off a hole card.
import { HOLE_COUNT } from './constants'

export const MIN_CLUB_MEMBERS = 3
export const TIP_MAX = 500
export const TITLE_MAX = 60
export const PLACEHOLDER_TIP = 'Tipp folgt – der Klub ergänzt hier bald einen Hinweis zu dieser Bahn.'

const round1 = (n) => Math.round(n * 10) / 10
const holeList = () => Array.from({ length: HOLE_COUNT }, (_, i) => i + 1)

/** Placeholder text for a hole nobody has described yet. */
export function defaultHole(number) {
  return {
    number,
    title: `Bahn ${number}`,
    tip: PLACEHOLDER_TIP,
    par: null,
    difficulty: null,
    photoUrl: null,
    photoPath: null,
    placeholder: true,
    updatedAt: null,
  }
}

/**
 * Merges Firestore docs (id -> data) over the placeholders so that all 18 holes always exist.
 * A doc with empty title/tip falls back to the placeholder text for that field.
 */
export function mergeHoles(docs = {}) {
  return holeList().map((n) => {
    const base = defaultHole(n)
    const d = docs[n] || docs[String(n)]
    if (!d) return base
    const title = typeof d.title === 'string' && d.title.trim() ? d.title.trim() : base.title
    const hasTip = typeof d.tip === 'string' && d.tip.trim()
    return {
      ...base,
      title,
      tip: hasTip ? d.tip.trim() : base.tip,
      par: Number.isInteger(d.par) ? d.par : null,
      difficulty: Number.isInteger(d.difficulty) ? d.difficulty : null,
      photoUrl: typeof d.photoUrl === 'string' && d.photoUrl ? d.photoUrl : null,
      photoPath: typeof d.photoPath === 'string' && d.photoPath ? d.photoPath : null,
      placeholder: !hasTip && !d.photoUrl,
      updatedAt: d.updatedAt || null,
    }
  })
}

/**
 * Per-hole counters of a member's own games (normalised games from lib/stats.js):
 * holeN[i] = how often hole i+1 was played, holeAces[i] = how often it was a hole in one.
 */
export function holeCounts(games) {
  const holeN = Array(HOLE_COUNT).fill(0)
  const holeAces = Array(HOLE_COUNT).fill(0)
  for (const g of games || []) {
    ;(g.holes || []).forEach((h, i) => {
      if (h == null || i >= HOLE_COUNT) return
      holeN[i]++
      if (h === 1) holeAces[i]++
    })
  }
  return { holeN, holeAces }
}

/** Own numbers per hole from computeStats() output + holeCounts(). */
export function ownHoleStats(stats, counts) {
  return holeList().map((n) => {
    const i = n - 1
    const plays = counts.holeN[i] || 0
    return {
      number: n,
      avg: stats.holeAvg?.[i] ?? null,
      best: stats.holeBest?.[i] ?? null,
      plays,
      aces: counts.holeAces[i] || 0,
      aceRate: plays ? round1((counts.holeAces[i] / plays) * 100) : null,
    }
  })
}

const isList18 = (v) => Array.isArray(v) && v.length === HOLE_COUNT

/**
 * Club numbers per hole from the opt-in publicStats docs.
 * - avg: weighted by how often each member played the hole (holeN). Older docs without
 *   holeN are weighted by their round count (approximation, flagged with `approx`).
 * - aceRate: only from docs that carry holeN + holeAces.
 * - Holes with fewer than `min` contributing members are hidden (avg = null).
 */
export function clubHoleStats(club, { min = MIN_CLUB_MEMBERS } = {}) {
  return holeList().map((n) => {
    const i = n - 1
    let sum = 0
    let weight = 0
    let members = 0
    let approx = false
    let aceN = 0
    let aceSum = 0
    for (const m of club || []) {
      const avg = isList18(m.holeAvg) ? m.holeAvg[i] : null
      if (typeof avg !== 'number' || !Number.isFinite(avg)) continue
      const exact = isList18(m.holeN)
      const w = exact ? Number(m.holeN[i]) || 0 : Number(m.rounds) || 0
      if (w <= 0) continue
      sum += avg * w
      weight += w
      members++
      if (!exact) approx = true
      if (exact && isList18(m.holeAces)) {
        aceN += w
        aceSum += Number(m.holeAces[i]) || 0
      }
    }
    const enough = members >= min
    return {
      number: n,
      avg: enough ? round1(sum / weight) : null,
      members,
      plays: weight,
      approx,
      aceRate: enough && aceN ? round1((aceSum / aceN) * 100) : null,
      hidden: !enough,
    }
  })
}

/** Validates admin input; returns { ok, errors, value } where value is the Firestore payload (no timestamps). */
export function validateHoleInput(number, input) {
  const errors = []
  const title = String(input.title ?? '').trim()
  const tip = String(input.tip ?? '').trim()
  if (!Number.isInteger(number) || number < 1 || number > HOLE_COUNT) errors.push('Ungültige Bahnnummer.')
  if (title.length > TITLE_MAX) errors.push(`Titel: maximal ${TITLE_MAX} Zeichen.`)
  if (tip.length > TIP_MAX) errors.push(`Tipp: maximal ${TIP_MAX} Zeichen.`)
  const par = input.par === '' || input.par == null ? null : Number(input.par)
  if (par != null && (!Number.isInteger(par) || par < 1 || par > 7)) errors.push('Par: Zahl von 1 bis 7.')
  const difficulty = input.difficulty === '' || input.difficulty == null ? null : Number(input.difficulty)
  if (difficulty != null && (!Number.isInteger(difficulty) || difficulty < 1 || difficulty > 5))
    errors.push('Schwierigkeit: Zahl von 1 bis 5.')
  const photoUrl = String(input.photoUrl ?? '').trim() || null
  if (photoUrl && (!/^https:\/\//.test(photoUrl) || photoUrl.length > 800)) errors.push('Bild-URL muss mit https:// beginnen.')
  return {
    ok: errors.length === 0,
    errors,
    value: {
      number,
      title,
      tip,
      par,
      difficulty,
      photoUrl,
      photoPath: photoUrl ? input.photoPath || null : null,
    },
  }
}
