// Anonymous usage statistics – pure logic (no Firebase / Vue / DOM imports, unit-tested).
//
// LEGAL DESIGN (no consent needed under Swiss nDSG / GDPR, see README "Anonyme Nutzungsstatistik"):
//   * Only AGGREGATE COUNTERS are written: usageStats/{YYYY-MM-DD} gets `increment(n)` on fixed keys.
//   * No user id, no device id, no cookie, no random session id, no IP, nothing that links two
//     sessions. The only per-session state is kept in sessionStorage (this tab, deleted when the
//     tab is closed) and never sent anywhere: elapsed time, which thresholds / features were
//     already counted. localStorage is NOT used.
//   * The only dimension is the user TYPE: 'mitglied' (logged-in account, any role) or 'gast'.
//
// Document shape (all values are non-negative integers, every key is allow-listed in firestore.rules):
//   sessions.{type}                      started sessions
//   durations.{type}.{ge1m|ge5m|ge15m|ge30m}   sessions whose ACTIVE (visible) time reached 1/5/15/30 min
//   features.{featureKey}.{type}         features used – at most once per session
//   views.{routeName}.{type}             page views (route names only, never params / query)
//   rounds.{type}                        finished rounds (once per round)
//   actions.{type}                       total feature calls (not de-duplicated)
//   pwa.{standalone|browser}             sessions in the installed app vs. the browser
//   onboarding.{open|skip|complete|try}.{type}   first-run guide events
//
// Stored in THREE documents per UTC day (a rules request may evaluate at most 1000 expressions):
//   usageStats/{day}    sessions, durations, rounds, actions, pwa, onboarding
//   usageStats/{day}_f  features   ({featureKey}.{type} at the top level)
//   usageStats/{day}_v  views      ({routeName}.{type} at the top level)
//
// Why "reached" thresholds instead of one bucket per session: a bucket can only be known when the
// session is over, but a tab can be closed at any moment (mobile browsers do not reliably fire an
// event). A counter that is incremented once when the active time CROSSES a threshold is exact,
// needs no "session end" event and stays strictly increasing (the rules reject decrements).
// The buckets lt1m / 1to5m / 5to15m / 15to30m / gt30m are derived in the admin page.

import { USAGE_FEATURE_KEYS } from './features.js'

export const TYPES = Object.freeze(['mitglied', 'gast'])
export const isType = (t) => t === 'mitglied' || t === 'gast'

/** A session ends after this long in the background (visibilitychange / pagehide). */
export const IDLE_MS = 30 * 60 * 1000

/** Active-time thresholds in ms, ascending. */
export const THRESHOLDS = Object.freeze({
  ge1m: 60 * 1000,
  ge5m: 5 * 60 * 1000,
  ge15m: 15 * 60 * 1000,
  ge30m: 30 * 60 * 1000,
})
export const THRESHOLD_KEYS = Object.freeze(Object.keys(THRESHOLDS))

/** Display buckets (derived from sessions + the threshold counters). */
export const BUCKETS = Object.freeze([
  { key: 'lt1m', label: 'unter 1 Min.' },
  { key: '1to5m', label: '1–5 Min.' },
  { key: '5to15m', label: '5–15 Min.' },
  { key: '15to30m', label: '15–30 Min.' },
  { key: 'gt30m', label: 'über 30 Min.' },
])

/** Bucket of an active time in ms. */
export function bucketize(ms) {
  const n = Number(ms)
  if (!Number.isFinite(n) || n < THRESHOLDS.ge1m) return 'lt1m'
  if (n < THRESHOLDS.ge5m) return '1to5m'
  if (n < THRESHOLDS.ge15m) return '5to15m'
  if (n < THRESHOLDS.ge30m) return '15to30m'
  return 'gt30m'
}

// ---- allow-lists (kept in sync with firestore.rules by tests/usage.test.js) -----------------
export const USAGE_FEATURES = Object.freeze([...USAGE_FEATURE_KEYS])

/** Route names that are counted as views. Admin / editor screens are deliberately left out. */
export const USAGE_VIEWS = Object.freeze([
  'start', 'setup', 'login', 'signup', 'password-reset', 'account', 'play', 'ranking',
  'statistik', 'turniere', 'turnier', 'turnier-live', 'vergleich', 'training', 'bahnen',
  'gast-hinweis', 'gesperrt', 'join', 'live-play', 'live-ranking', 'gameinfo', 'datenschutz',
])
/** Route names that are NOT counted (admin only / editors). Every router name must be in one list. */
export const USAGE_VIEWS_IGNORED = Object.freeze([
  'turnier-neu', 'turnier-bearbeiten', 'saison-neu', 'saison-bearbeiten', 'rollen',
  'bahnen-bearbeiten', 'bahn-linie-bearbeiten', 'mitglieder', 'mitglied', 'admin-statistik', 'member-claims',
])
export const PWA_MODES = Object.freeze(['standalone', 'browser'])
export const ONBOARDING_EVENTS = Object.freeze(['open', 'skip', 'complete', 'try'])

export const isUsageFeature = (k) => typeof k === 'string' && USAGE_FEATURES.includes(k)
export const isUsageView = (k) => typeof k === 'string' && USAGE_VIEWS.includes(k)

/** UTC day key YYYY-MM-DD (the document id). */
export function dayKey(date = new Date()) {
  return new Date(date).toISOString().slice(0, 10)
}

// ---- counter buffer ---------------------------------------------------------------------
// Collects increments per day; `drain()` returns { day: nestedObject } and empties the buffer.

export function createBuffer() {
  const days = new Map() // day -> { 'a.b.c': n }
  return {
    add(day, path, n = 1) {
      if (!day || !path || !Number.isFinite(n) || n <= 0) return
      const d = days.get(day) || {}
      d[path] = (d[path] || 0) + Math.floor(n)
      days.set(day, d)
    },
    get size() {
      return days.size
    },
    isEmpty: () => days.size === 0,
    /** Plain copy { day: { 'a.b.c': n } } (e.g. to keep the counters over a reload in sessionStorage). */
    snapshot() {
      return Object.fromEntries([...days].map(([day, flat]) => [day, { ...flat }]))
    },
    /** Adds a snapshot() back; invalid entries are ignored. */
    restore(snap) {
      if (!snap || typeof snap !== 'object') return
      for (const [day, flat] of Object.entries(snap)) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !flat || typeof flat !== 'object') continue
        for (const [path, n] of Object.entries(flat)) if (isAllowedPath(path)) this.add(day, path, Number(n))
      }
    },
    clear() {
      days.clear()
    },
    drain() {
      const out = {}
      for (const [day, flat] of days) out[day] = nest(flat)
      days.clear()
      return out
    },
    /** Like drain() but flat: { day: { 'a.b.c': n } }. */
    drainFlat() {
      const out = this.snapshot()
      days.clear()
      return out
    },
  }
}

/** Keys per write for the feature / view documents (a rules request may evaluate 1000 expressions). */
export const WRITE_CHUNK = 4

/**
 * Splits one day's flat counters into the documents they belong to (see header) and chunks the
 * feature / view documents. Paths inside _f / _v documents lose their first segment.
 * @returns {{ id: string, flat: Record<string, number> }[]}
 */
export function planWrites(day, flat, chunk = WRITE_CHUNK) {
  const core = {}
  const groups = { _f: {}, _v: {} } // suffix -> { key: { path: n } }
  for (const [path, n] of Object.entries(flat || {})) {
    const [head, key, ...rest] = path.split('.')
    if (head === 'features' || head === 'views') {
      const g = groups[head === 'features' ? '_f' : '_v']
      ;(g[key] = g[key] || {})[rest.join('.')] = n
    } else core[path] = n
  }
  const out = []
  if (Object.keys(core).length) out.push({ id: day, flat: core })
  for (const [suffix, g] of Object.entries(groups)) {
    const keys = Object.keys(g)
    for (let i = 0; i < keys.length; i += chunk) {
      const part = {}
      for (const k of keys.slice(i, i + chunk)) for (const [sub, n] of Object.entries(g[k])) part[`${k}.${sub}`] = n
      out.push({ id: day + suffix, flat: part })
    }
  }
  return out
}

/** Firestore field path; segments that are not plain identifiers (route names like turnier-live) are quoted. */
export const fieldPath = (path) =>
  path.split('.').map((s) => (/^[A-Za-z_][A-Za-z_0-9]*$/.test(s) ? s : `\`${s}\``)).join('.')

/**
 * Body of a Firestore REST `documents:commit` call that increments the counters (creates the
 * document if missing). Used with fetch({ keepalive: true }) while the page is being hidden /
 * unloaded, where an SDK write would be cut off.
 */
export function commitBody(projectId, plan) {
  const prefix = `projects/${projectId}/databases/(default)/documents/usageStats/`
  return {
    writes: plan.map(({ id, flat }) => ({
      transform: {
        document: prefix + id,
        fieldTransforms: Object.entries(flat).map(([path, n]) => ({
          fieldPath: fieldPath(path),
          increment: { integerValue: String(n) },
        })),
      },
    })),
  }
}

/** { 'features.practice.gast': 2 } -> { features: { practice: { gast: 2 } } } */
export function nest(flat) {
  const out = {}
  for (const [path, n] of Object.entries(flat)) {
    const parts = path.split('.')
    let o = out
    parts.slice(0, -1).forEach((p) => {
      o = o[p] = o[p] || {}
    })
    o[parts[parts.length - 1]] = n
  }
  return out
}

/** Every leaf path of a nested counter object ("a.b.c"). */
export function leafPaths(obj, prefix = '') {
  const out = []
  for (const [k, v] of Object.entries(obj || {})) {
    const p = prefix ? `${prefix}.${k}` : k
    if (v && typeof v === 'object') out.push(...leafPaths(v, p))
    else out.push(p)
  }
  return out
}

/** Validates a counter path against the allow-lists. Used by the client before it records anything. */
export function isAllowedPath(path) {
  const p = String(path).split('.')
  const type = p[p.length - 1]
  switch (p[0]) {
    case 'sessions':
    case 'rounds':
    case 'actions':
      return p.length === 2 && isType(type)
    case 'durations':
      return p.length === 3 && isType(p[1]) && THRESHOLD_KEYS.includes(p[2])
    case 'features':
      return p.length === 3 && isUsageFeature(p[1]) && isType(type)
    case 'views':
      return p.length === 3 && isUsageView(p[1]) && isType(type)
    case 'pwa':
      return p.length === 2 && PWA_MODES.includes(type)
    case 'onboarding':
      return p.length === 3 && ONBOARDING_EVENTS.includes(p[1]) && isType(type)
    default:
      return false
  }
}

// ---- per-session state (sessionStorage only) ----------------------------------------------
export const SESSION_KEY = 'mcbern.usage.session'

const fresh = () => ({ counted: false, activeMs: 0, activeSince: null, hiddenAt: null, reached: [], once: [] })

/**
 * Tracks ONE session in memory (+ sessionStorage so a reload keeps counting the same session).
 * Contains no identifier of any kind: only elapsed time and "already counted" markers.
 */
export function createSession({ storage = null, now = Date.now, idleMs = IDLE_MS } = {}) {
  let st = fresh()
  try {
    const raw = storage?.getItem(SESSION_KEY)
    const parsed = raw ? JSON.parse(raw) : null
    if (parsed && typeof parsed === 'object') st = { ...fresh(), ...parsed }
  } catch {
    st = fresh()
  }
  const save = () => {
    try {
      storage?.setItem(SESSION_KEY, JSON.stringify(st))
    } catch {
      /* private mode: in-memory only */
    }
  }
  const reset = () => {
    st = fresh()
  }
  const active = (t) => st.activeMs + (st.activeSince != null ? Math.max(0, t - st.activeSince) : 0)

  const api = {
    /** Call once at start with the current visibility. Returns true when this is a NEW session. */
    start(visible = true) {
      const t = now()
      let isNew = st.counted === false
      if (st.hiddenAt != null && t - st.hiddenAt > idleMs) {
        reset()
        isNew = true
      }
      st.hiddenAt = null
      st.activeSince = visible ? t : null
      if (!visible) st.hiddenAt = t
      save()
      return isNew
    },
    /** App went to the background. */
    hide() {
      const t = now()
      if (st.activeSince != null) st.activeMs += Math.max(0, t - st.activeSince)
      st.activeSince = null
      st.hiddenAt = t
      save()
    },
    /** App is visible again. Returns true when the pause was longer than idleMs (= NEW session). */
    show() {
      const t = now()
      let isNew = false
      if (st.hiddenAt != null && t - st.hiddenAt > idleMs) {
        reset()
        isNew = true
      }
      st.hiddenAt = null
      st.activeSince = t
      save()
      return isNew
    },
    get counted() {
      return st.counted
    },
    markCounted() {
      st.counted = true
      save()
    },
    activeMs: () => active(now()),
    /** Thresholds crossed since the last call (each is returned exactly once per session). */
    dueThresholds() {
      const a = active(now())
      const due = THRESHOLD_KEYS.filter((k) => a >= THRESHOLDS[k] && !st.reached.includes(k))
      if (due.length) {
        st.reached = [...st.reached, ...due]
        save()
      }
      return due
    },
    /** ms until the next threshold is crossed while visible (null = none left / not visible). */
    nextThresholdIn() {
      if (st.activeSince == null) return null
      const a = active(now())
      const next = THRESHOLD_KEYS.find((k) => !st.reached.includes(k))
      return next ? Math.max(0, THRESHOLDS[next] - a) : null
    },
    /** true the first time `key` is seen in this session. */
    once(key) {
      if (st.once.includes(key)) return false
      st.once = [...st.once, key]
      save()
      return true
    },
    /** snapshot for tests (no identifiers in here). */
    snapshot: () => JSON.parse(JSON.stringify(st)),
  }
  return api
}

// ---- admin aggregation ---------------------------------------------------------------------
const num = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0)
const pair = (o) => ({ mitglied: num(o?.mitglied), gast: num(o?.gast) })
const total = (p) => p.mitglied + p.gast

/** Date keys of the last `days` days up to and including `today` (UTC), oldest first. */
export function dayRange(days, today = new Date()) {
  const base = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate())
  return Array.from({ length: days }, (_, i) => dayKey(new Date(base - (days - 1 - i) * 86400000)))
}

export const RANGES = Object.freeze({
  '7d': { label: '7 Tage', days: 7, group: 'day' },
  '30d': { label: '30 Tage', days: 30, group: 'day' },
  '12m': { label: '12 Monate', days: null, group: 'month' }, // the 12 calendar months up to today
})

/** Day keys for a range key ('7d' | '30d' | '12m'); '12m' starts on the 1st of the month 11 months ago. */
export function rangeDays(range, today = new Date()) {
  const r = RANGES[range] || RANGES['7d']
  if (r.days) return dayRange(r.days, today)
  const end = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate())
  const start = Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 11, 1)
  return dayRange(Math.round((end - start) / 86400000) + 1, today)
}

/** Derives the five duration buckets from sessions + threshold counters (per type). */
export function durationBuckets(sessions, d) {
  const g1 = num(d?.ge1m), g5 = num(d?.ge5m), g15 = num(d?.ge15m), g30 = num(d?.ge30m)
  const s = num(sessions)
  // counters are written independently, so enforce monotonic order against reordering / races
  const a = Math.min(g1, s), b = Math.min(g5, a), c = Math.min(g15, b), e = Math.min(g30, c)
  return { lt1m: s - a, '1to5m': a - b, '5to15m': b - c, '15to30m': c - e, gt30m: e }
}

/**
 * Joins the three documents of a day into the logical shape { sessions, …, features, views }.
 * @param {Record<string, object>} raw  snapshot data by document id ('2026-12-09', '2026-12-09_f', '2026-12-09_v')
 */
export function mergeDayDocs(raw) {
  const out = {}
  for (const [id, data] of Object.entries(raw || {})) {
    const day = id.slice(0, 10)
    const d = (out[day] = out[day] || {})
    if (id.length === 10) Object.assign(d, data)
    else if (id.endsWith('_f')) d.features = data
    else if (id.endsWith('_v')) d.views = data
  }
  return out
}

/**
 * @param {Record<string, object>} docs  merged day docs by day (see mergeDayDocs)
 * @param {string[]} days                the days in range (oldest first)
 * @param {'day'|'month'} group          chart granularity
 */
export function aggregateUsage(docs, days, group = 'day') {
  const sessions = { mitglied: 0, gast: 0 }
  const rounds = { mitglied: 0, gast: 0 }
  const reached = { mitglied: {}, gast: {} }
  const features = {}
  const views = {}
  const pwa = { standalone: 0, browser: 0 }
  const onboarding = Object.fromEntries(ONBOARDING_EVENTS.map((k) => [k, { mitglied: 0, gast: 0 }]))
  const seriesMap = new Map()
  let docsFound = 0

  for (const day of days) {
    const d = docs?.[day]
    const key = group === 'month' ? day.slice(0, 7) : day
    if (!seriesMap.has(key)) seriesMap.set(key, { key, mitglied: 0, gast: 0 })
    if (!d) continue
    docsFound++
    const s = pair(d.sessions)
    const row = seriesMap.get(key)
    row.mitglied += s.mitglied
    row.gast += s.gast
    for (const t of TYPES) {
      sessions[t] += s[t]
      rounds[t] += pair(d.rounds)[t]
      for (const k of THRESHOLD_KEYS) reached[t][k] = (reached[t][k] || 0) + num(d.durations?.[t]?.[k])
    }
    for (const [k, v] of Object.entries(d.features || {})) {
      const p = pair(v)
      const f = (features[k] = features[k] || { mitglied: 0, gast: 0 })
      f.mitglied += p.mitglied
      f.gast += p.gast
    }
    for (const [k, v] of Object.entries(d.views || {})) {
      const p = pair(v)
      const f = (views[k] = views[k] || { mitglied: 0, gast: 0 })
      f.mitglied += p.mitglied
      f.gast += p.gast
    }
    for (const k of ONBOARDING_EVENTS) {
      const p = pair(d.onboarding?.[k])
      onboarding[k].mitglied += p.mitglied
      onboarding[k].gast += p.gast
    }
    pwa.standalone += num(d.pwa?.standalone)
    pwa.browser += num(d.pwa?.browser)
  }

  const buckets = {}
  for (const t of TYPES) buckets[t] = durationBuckets(sessions[t], reached[t])
  const bucketTotals = BUCKETS.map((b) => ({
    ...b,
    mitglied: buckets.mitglied[b.key],
    gast: buckets.gast[b.key],
    total: buckets.mitglied[b.key] + buckets.gast[b.key],
  }))
  const sessionsTotal = sessions.mitglied + sessions.gast
  const longSessions = bucketTotals.slice(1).reduce((a, b) => a + b.total, 0)

  const rank = (obj, labels = {}) =>
    Object.entries(obj)
      .map(([key, p]) => ({ key, label: labels[key] || key, mitglied: p.mitglied, gast: p.gast, total: total(p) }))
      .filter((r) => r.total > 0)
      .sort((a, b) => b.total - a.total || a.key.localeCompare(b.key))

  return {
    empty: sessionsTotal === 0 && docsFound === 0,
    docsFound,
    sessions: { ...sessions, total: sessionsTotal },
    rounds: { ...rounds, total: rounds.mitglied + rounds.gast },
    series: [...seriesMap.values()],
    featureRank: rank(features),
    viewRank: rank(views),
    buckets: bucketTotals,
    medianBucket: medianBucket(bucketTotals),
    longShare: sessionsTotal ? longSessions / sessionsTotal : 0,
    pwa,
    onboarding: ONBOARDING_EVENTS.map((k) => ({ key: k, ...onboarding[k], total: onboarding[k].mitglied + onboarding[k].gast })),
    sessionsPerDay: days.length ? sessionsTotal / days.length : 0,
  }
}

/** Bucket that contains the median session. */
export function medianBucket(bucketTotals) {
  const n = bucketTotals.reduce((a, b) => a + b.total, 0)
  if (!n) return null
  let acc = 0
  for (const b of bucketTotals) {
    acc += b.total
    if (acc >= n / 2) return b
  }
  return null
}
