// Feature-use registry for the badge system (pure, no Firebase / Vue imports).
//
// `trackFeature(key)` (see ../stores/badges.js) records the FIRST use of a feature as a
// timestamp: users/{uid}.featureUse = { [key]: epochMillis }. Guests keep the same map in
// localStorage; it is merged into the account on the next login.
//
// `usage: false` keeps a key out of the anonymous usage statistics (see USAGE_FEATURE_KEYS).
// `available: false` marks features that live on other branches and are not merged yet. Their
// badges stay hidden (and do not count towards "X von Y") until the flag is flipped to true in
// the merge commit that wires the matching trackFeature() call.

export const FEATURES = Object.freeze({
  // ---- merged features ------------------------------------------------------------------
  qr_host: { label: 'Gemeinsames Spiel gestartet', explore: true, available: true },
  qr_join: { label: 'Gemeinsamem Spiel beigetreten', explore: true, available: true },
  qr_crowd: { label: 'Gemeinsames Spiel mit 3+ Geräten', explore: false, available: true, usage: false },
  share_image: { label: 'Ergebnis als Bild geteilt', explore: true, available: true },
  handicap_view: { label: 'Handicap angeschaut', explore: true, available: true },
  club_optin: { label: 'Bei der Klub-Rangliste mitgemacht', explore: true, available: true, usage: false },
  club_compare: { label: 'Klub-Vergleich angeschaut', explore: true, available: true },
  club_top3: { label: 'Top 3 der Klub-Rangliste', explore: false, available: true, usage: false },
  club_top2: { label: 'Platz 1–2 der Klub-Rangliste', explore: false, available: true, usage: false },
  club_first: { label: 'Platz 1 der Klub-Rangliste', explore: false, available: true, usage: false },
  email_verified: { label: 'E-Mail bestätigt', explore: true, available: true, usage: false },
  profile_complete: { label: 'Profil vollständig', explore: true, available: true, usage: false },
  group_game: { label: 'Mit anderen gespielt', explore: false, available: true },
  tournament_registered: { label: 'Für Turnier angemeldet', explore: true, available: true, usage: false },
  tournament_finished: { label: 'Turnier abgeschlossen', explore: false, available: true, usage: false },
  marker_confirmed: { label: 'Runde als Zähler bestätigt', explore: false, available: true },
  tournament_podium: { label: 'Turnier-Podest', explore: false, available: true, usage: false },
  tournament_win: { label: 'Turnier gewonnen', explore: false, available: true, usage: false },
  live_view: { label: 'Live-Rangliste geöffnet', explore: true, available: true }, // feature/live-leaderboard (merged, wired in TournamentLiveView)
  season_view: { label: 'Jahreswertung angeschaut', explore: true, available: true }, // feature/season (merged, wired in SeasonPanel)
  hole_info: { label: 'Bahn-Infos geöffnet', explore: true, available: true }, // feature/hole-info (merged, wired in HoleInfoSheet + HolesView)
  pwa_installed: { label: 'App installiert', explore: true, available: true, usage: false }, // feature/pwa (merged, wired in lib/pwa.js)
  head_to_head: { label: 'Direktvergleich geöffnet', explore: true, available: true }, // feature/head-to-head (wired in HeadToHeadView)
  practice: { label: 'Trainingsmodus genutzt', explore: true, available: true }, // feature/practice (wired in PracticeView)
  // hidden milestones for «Trainingsfleiss» (not explorer features), see ./practiceBadges.js
  practice_1: { label: '1 Training', explore: false, available: true, usage: false },
  practice_10: { label: '10 Trainings', explore: false, available: true, usage: false },
  practice_50: { label: '50 Trainings', explore: false, available: true, usage: false },
})

export const FEATURE_KEYS = Object.keys(FEATURES)

// `usage: false` = state/milestone keys (rank reached, e-mail verified, hidden counters …) that are
// derived from data and fire on load, not because somebody used a feature. The anonymous usage
// statistics (lib/usage.js) only count the other keys.
export const USAGE_FEATURE_KEYS = FEATURE_KEYS.filter((k) => FEATURES[k].usage !== false)

export const isFeatureKey = (key) => typeof key === 'string' && Object.hasOwn(FEATURES, key)

/** Feature keys that count for the "Entdecker" meta badge (only the available ones). */
export function exploreKeys(features = FEATURES) {
  return Object.keys(features).filter((k) => features[k].explore && features[k].available)
}

export const isAvailable = (key, features = FEATURES) => Boolean(features[key]?.available)

/** Cleans a stored map: only known keys with finite positive numbers survive. */
export function sanitizeUses(raw, features = FEATURES) {
  const out = {}
  if (!raw || typeof raw !== 'object') return out
  for (const [k, v] of Object.entries(raw)) {
    if (!Object.hasOwn(features, k)) continue
    const n = typeof v === 'number' ? v : typeof v?.toMillis === 'function' ? v.toMillis() : Number(v)
    if (Number.isFinite(n) && n > 0) out[k] = n
  }
  return out
}

/** Union of two use maps; the earlier timestamp wins (= first use). */
export function mergeUses(a, b) {
  const out = { ...(a || {}) }
  for (const [k, v] of Object.entries(b || {})) {
    if (out[k] == null || v < out[k]) out[k] = v
  }
  return out
}

/** Keys present in `next` that are missing (or later) in `prev`. */
export function newUses(prev, next) {
  const out = {}
  for (const [k, v] of Object.entries(next || {})) {
    if (!prev || prev[k] == null || v < prev[k]) out[k] = v
  }
  return out
}

// ---- guest storage (localStorage) ---------------------------------------------------------
export const GUEST_KEY = 'mcbern.featureUse.v1'

export function readGuestUses(storage = globalThis.localStorage) {
  try {
    return sanitizeUses(JSON.parse(storage?.getItem(GUEST_KEY) || '{}'))
  } catch {
    return {}
  }
}
export function writeGuestUses(uses, storage = globalThis.localStorage) {
  try {
    if (uses && Object.keys(uses).length) storage?.setItem(GUEST_KEY, JSON.stringify(uses))
    else storage?.removeItem(GUEST_KEY)
  } catch {
    /* storage unavailable */
  }
}
