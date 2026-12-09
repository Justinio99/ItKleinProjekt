// Anonymous, consent-free usage statistics (browser side). Logic lives in ./usageCore.js.
//
// What leaves the device: increments of aggregate counters in usageStats/{UTC day}. Nothing else.
// No user / device / session id, no cookie, no localStorage, no cross-session link. The per-session
// state (elapsed time, "already counted" markers) lives in sessionStorage / memory of this tab only.
// The only dimension is 'mitglied' (logged-in account) vs 'gast'.
//
// Everything is best-effort and silent: a failing write (offline for days, rules not deployed,
// ad-blocker) never shows an error and never affects the app.

import { useAuthStore } from '../stores/auth'
import { firebaseConfig } from './firebaseConfig'
import {
  commitBody,
  createBuffer,
  createSession,
  dayKey,
  isAllowedPath,
  nest,
  planWrites,
  isUsageFeature,
  isUsageView,
  ONBOARDING_EVENTS,
} from './usageCore.js'

const OPT_OUT_KEY = 'mcbern.nostats' // sessionStorage: "?nostats" for the rest of this tab session
const FLUSH_MIN_MS = 30_000
const FLUSH_JITTER_MS = 30_000 // flush every 30–60 s (random, spreads the load on the day document)

let enabled = null
let session = null
let buffer = null
let typed = false // auth state known → events can be typed
let events = [] // events recorded before the user type was known
let flushTimer = null
let thresholdTimer = null
let fsModule = null
let fsLoading = null
let started = false

function safeSession() {
  try {
    return globalThis.sessionStorage || null
  } catch {
    return null
  }
}

/** Not counted: dev/localhost, emulators, `?nostats` (this tab session), build flag. */
export function usageEnabled() {
  if (enabled != null) return enabled
  enabled = false
  try {
    if (typeof window === 'undefined') return false
    const env = import.meta.env || {}
    if (env.VITE_DISABLE_USAGE_STATS === '1') return false
    const force = env.VITE_USAGE_STATS_FORCE === '1' // emulator end-to-end test only
    const host = location.hostname
    if (!force && (host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host.endsWith('.local'))) return false
    if (!force && env.VITE_USE_EMULATORS === '1') return false
    const ss = safeSession()
    const q = new URLSearchParams(location.search)
    if (q.has('nostats')) {
      const v = q.get('nostats')
      if (v === '0' || v === 'off' || v === 'false') ss?.removeItem(OPT_OUT_KEY)
      else ss?.setItem(OPT_OUT_KEY, '1')
    }
    if (ss?.getItem(OPT_OUT_KEY) === '1') return false
    enabled = true
  } catch {
    enabled = false
  }
  return enabled
}

const currentType = () => (useAuthStore().isLoggedIn ? 'mitglied' : 'gast')

function inc(base, { typedPath = true, day = dayKey() } = {}) {
  const path = typedPath ? `${base}.${currentType()}` : base
  if (!isAllowedPath(path)) return
  buffer.add(day, path, 1)
}

function pwaMode() {
  try {
    const standalone =
      window.matchMedia?.('(display-mode: standalone)')?.matches || window.navigator.standalone === true
    return standalone ? 'standalone' : 'browser'
  } catch {
    return 'browser'
  }
}

function countSession() {
  session.markCounted()
  inc('sessions')
  inc(`pwa.${pwaMode()}`, { typedPath: false })
}

function apply(ev) {
  const type = currentType()
  switch (ev.kind) {
    case 'view':
      inc(`views.${ev.name}`, { day: ev.day })
      break
    case 'feature':
      inc('actions', { day: ev.day })
      if (session.once(`f:${ev.name}:${type}`)) inc(`features.${ev.name}`, { day: ev.day })
      break
    case 'onboarding':
      inc(`onboarding.${ev.name}`, { day: ev.day })
      break
    case 'round':
      if (session.once(`r:${ev.name}:${type}`)) inc('rounds', { day: ev.day })
      break
  }
}

function record(ev) {
  if (!usageEnabled()) return
  if (!buffer) {
    buffer = createBuffer()
    session = createSession({ storage: safeSession() })
  }
  const e = { ...ev, day: dayKey() }
  if (!typed) events.push(e)
  else apply(e)
  schedule()
}

// ---- public API (all safe no-ops when disabled) ---------------------------------------------
/** A page was opened. Only the route NAME is counted, never params, query or join codes. */
export function usageView(routeName) {
  if (isUsageView(routeName)) record({ kind: 'view', name: routeName })
}
/** A feature was used (called from trackFeature). Counted once per session and type. */
export function usageFeature(key) {
  if (isUsageFeature(key)) record({ kind: 'feature', name: key })
}
/** First-run guide event: 'open' | 'skip' | 'complete' | 'try' (counted every time). */
export function usageOnboarding(event) {
  if (ONBOARDING_EVENTS.includes(event)) record({ kind: 'onboarding', name: event })
}
/** A round was finished. `key` only de-duplicates within this session and is never sent. */
export function usageRound(key) {
  record({ kind: 'round', name: String(key ?? 'x') })
}

// ---- writing --------------------------------------------------------------------------------
function loadFirestore() {
  if (fsModule) return Promise.resolve(fsModule)
  if (!fsLoading) {
    fsLoading = Promise.all([import('./firebaseDb'), import('firebase/firestore')])
      .then(([{ db }, f]) => (fsModule = { db, ...f }))
      .catch(() => null)
  }
  return fsLoading
}

function withIncrements(obj, increment) {
  const out = {}
  for (const [k, v] of Object.entries(obj)) out[k] = v && typeof v === 'object' ? withIncrements(v, increment) : increment(v)
  return out
}

function put(fs, id, data) {
  if (!data || !Object.keys(data).length) return
  try {
    // setDoc+merge creates the document on the first write and adds to it afterwards.
    fs.setDoc(fs.doc(fs.db, 'usageStats', id), withIncrements(data, fs.increment), { merge: true }).catch(() => {})
  } catch {
    /* silent */
  }
}

/** Normal path: Firestore SDK (offline writes are queued in the persistent cache and sent later). */
function write(fs, flatDays) {
  for (const [day, flat] of Object.entries(flatDays)) {
    for (const item of planWrites(day, flat)) put(fs, item.id, nest(item.flat))
  }
}

/**
 * While the page is hidden / unloaded an SDK write would be cut off, so the counters go out as one
 * fetch({ keepalive }) to the Firestore REST API (documents:commit with increment transforms).
 * Same documents, same rules; no auth header, no cookies, no body beyond the counters.
 */
function writeKeepalive(flatDays) {
  const emu = import.meta.env.DEV && import.meta.env.VITE_USE_EMULATORS === '1'
  const base = emu
    ? `http://127.0.0.1:${Number(import.meta.env.VITE_FIRESTORE_EMULATOR_PORT) || 8080}`
    : 'https://firestore.googleapis.com'
  const url = `${base}/v1/projects/${firebaseConfig.projectId}/databases/(default)/documents:commit?key=${firebaseConfig.apiKey}`
  const plan = Object.entries(flatDays).flatMap(([day, flat]) => planWrites(day, flat))
  if (!plan.length) return
  try {
    fetch(url, {
      method: 'POST',
      keepalive: true,
      credentials: 'omit',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(commitBody(firebaseConfig.projectId, plan)),
    }).catch(() => {})
  } catch {
    /* silent */
  }
}

// Counters that could not be sent before the page was unloaded (reload / navigation away) wait in
// sessionStorage of this tab and are sent after the next start. Counters only, no identifiers.
const PENDING_KEY = 'mcbern.usage.pending'

function stashPending() {
  try {
    safeSession()?.setItem(PENDING_KEY, JSON.stringify(buffer.snapshot()))
    buffer.clear()
  } catch {
    /* private mode: lost, which is fine */
  }
}

function restorePending() {
  try {
    const ss = safeSession()
    const raw = ss?.getItem(PENDING_KEY)
    if (!raw) return
    ss.removeItem(PENDING_KEY)
    buffer.restore(JSON.parse(raw))
  } catch {
    /* ignore */
  }
}

/** Writes everything collected so far. Called every 30–60 s while visible and when the app is hidden. */
export function flushUsage({ keepalive = false } = {}) {
  if (!buffer || buffer.isEmpty()) return
  if (keepalive && globalThis.navigator?.onLine !== false) return writeKeepalive(buffer.drainFlat())
  if (fsModule) return write(fsModule, buffer.drainFlat())
  // Firestore is not loaded yet and the page may be going away: park the counters in sessionStorage,
  // load Firestore and take them back; if the page is gone they are sent after the next start.
  stashPending()
  loadFirestore().then((fs) => {
    if (!fs) return
    restorePending()
    flushUsage()
  })
}

function scheduleFlush() {
  clearTimeout(flushTimer)
  flushTimer = setTimeout(() => {
    if (document.visibilityState === 'visible') flushUsage()
    scheduleFlush()
  }, FLUSH_MIN_MS + Math.random() * FLUSH_JITTER_MS)
}

// ---- session timing -------------------------------------------------------------------------
function creditThresholds() {
  for (const k of session.dueThresholds()) inc(`durations.${k}`)
}

function schedule() {
  clearTimeout(thresholdTimer)
  if (!session || !typed) return
  const wait = session.nextThresholdIn()
  if (wait == null) return
  thresholdTimer = setTimeout(() => {
    creditThresholds()
    schedule()
  }, Math.min(wait + 50, 2_000_000_000))
}

function onHidden() {
  if (!session) return
  clearTimeout(thresholdTimer)
  session.hide()
  if (typed) creditThresholds()
  flushUsage({ keepalive: true })
}

function onVisible() {
  if (!session) return
  if (session.show() && typed) countSession() // paused > 30 min = a new session
  schedule()
}

/**
 * Starts the session once the app is mounted. The user type (Mitglied / Gast) is only known after
 * Firebase Auth restored the login, so the session is counted (and queued events are typed) then.
 */
export async function initUsage() {
  if (started || !usageEnabled()) return
  started = true
  loadFirestore() // warm up, so the write on "hidden" / unload can run synchronously
  buffer = buffer || createBuffer()
  restorePending()
  session = session || createSession({ storage: safeSession() })
  const visible = document.visibilityState === 'visible'
  session.start(visible)
  document.addEventListener('visibilitychange', () => (document.visibilityState === 'hidden' ? onHidden() : onVisible()))
  window.addEventListener('pagehide', onHidden)
  // wait (max. 8 s) for Firebase Auth to know whether somebody is logged in
  const auth = useAuthStore()
  await Promise.race([auth.ready().catch(() => {}), new Promise((r) => setTimeout(r, 8000))])
  typed = true
  if (!session.counted) countSession()
  const queued = events
  events = []
  queued.forEach(apply)
  creditThresholds()
  schedule()
  scheduleFlush()
}
