// First-run guide («Willkommen / Was ist neu»): pure logic, no Vue / Firebase imports so it is
// easy to test. The guide is shown once per device and remembered in localStorage under a
// versioned key. A later «Was ist neu» for new features bumps ONBOARDING_VERSION (…v2, …v3),
// which makes the guide appear once more for everybody.

export const ONBOARDING_VERSION = 1
export const ONBOARDING_KEY = `mcbern.onboarding.v${ONBOARDING_VERSION}`

/**
 * Route names where the automatic guide would get in the way (deep links, shared games,
 * the big-screen live leaderboard, scoring, locked accounts). There the guide is NOT marked as
 * seen: it appears on the next normal start of the app.
 */
export const DEFERRED_ROUTES = new Set([
  'join', // /join, /join/:code (QR join)
  'live-play', // /live/:code
  'live-ranking', // /live/:code/ranking
  'turnier-live', // /turniere/:id/live (live leaderboard / TV mode)
  'play', // /Traks (scoring)
  'ranking', // /ranking (end of a game)
  'gesperrt',
])

/** True when this device has already finished or skipped the current guide version. */
export function readSeen(storage = globalThis.localStorage) {
  try {
    return storage?.getItem(ONBOARDING_KEY) === 'seen'
  } catch {
    return false
  }
}

export function writeSeen(storage = globalThis.localStorage) {
  try {
    storage?.setItem(ONBOARDING_KEY, 'seen')
  } catch {
    /* storage unavailable (private mode): the guide may show again, which is harmless */
  }
}

/**
 * Decides whether the guide opens automatically on this app start.
 * @param {object} o
 * @param {string|null|undefined} o.routeName  name of the route the app was opened with
 * @param {boolean} o.seen                     readSeen()
 * @param {boolean} [o.gameActive]             a local game with at least one scored hole, not finished
 * @param {boolean} [o.liveActive]             an unfinished shared (QR) game on this device
 * @returns {boolean}
 */
export function shouldAutoOpen({ routeName, seen, gameActive = false, liveActive = false }) {
  if (seen) return false
  if (routeName && DEFERRED_ROUTES.has(String(routeName))) return false
  if (gameActive || liveActive) return false
  return true
}

/** Clamp a slide index into [0, count - 1]. */
export function clampIndex(i, count) {
  if (!Number.isFinite(i) || count <= 0) return 0
  return Math.min(Math.max(Math.trunc(i), 0), count - 1)
}

/**
 * Swipe decision from the horizontal / vertical pointer movement (px).
 * @returns {-1|0|1} -1 = previous slide, 1 = next slide, 0 = no swipe
 */
export function swipeDirection(dx, dy, threshold = 48) {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return 0
  if (Math.abs(dx) < threshold || Math.abs(dx) < Math.abs(dy) * 1.2) return 0
  return dx < 0 ? 1 : -1
}
