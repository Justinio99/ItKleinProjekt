// Helpers for working with Firestore's persistent cache when the network is flaky or gone.
// Context: with the persistent local cache a *write* is applied locally at once and synced later,
// but its promise only resolves after the server confirmed it – so "await setDoc()" would hang
// while offline. And a *read* waits for the server first. These helpers keep the UI responsive.

export const isOnline = () => typeof navigator === 'undefined' || navigator.onLine !== false

export const OFFLINE_TEXT = 'Du bist offline. Diese Funktion braucht eine Internetverbindung.'

const TIMEOUT = Symbol('timeout')

/** Resolves with the promise result, or with TIMEOUT if it takes longer than `ms`. */
export function settleWithin(promise, ms) {
  let timer
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => resolve(TIMEOUT), ms)
  })
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}
export const timedOut = (v) => v === TIMEOUT

/**
 * Reads a query/collection. Online: from the server (like getDocs), but when the server does not
 * answer within `ms` (bad reception) the cached copy is returned instead. Offline: cache at once.
 */
export async function readDocs(query, ms = 6000) {
  const { getDocs, getDocsFromCache } = await import('firebase/firestore')
  if (!isOnline()) return getDocsFromCache(query)
  const res = await settleWithin(getDocs(query), ms)
  return timedOut(res) ? getDocsFromCache(query) : res
}

/** Same as readDocs for a single document (throws when offline and the doc is not cached). */
export async function readDoc(ref, ms = 6000) {
  const { getDoc, getDocFromCache } = await import('firebase/firestore')
  if (!isOnline()) return getDocFromCache(ref)
  const res = await settleWithin(getDoc(ref), ms)
  return timedOut(res) ? getDocFromCache(ref) : res
}

/** Throws a German error when offline – for actions that need the server (login, tournaments, …). */
export function assertOnline() {
  if (!isOnline()) throw new Error(OFFLINE_TEXT)
}
