// Firestore service for "Gemeinsames Spiel" (shared live game).
//
// Document: liveGames/{code}   (code = 8 random characters, the doc id AND the join code)
//   hostUid       string   uid of the host (Firebase anonymous or real account)
//   status        'open' | 'finished'
//   createdAt     Timestamp (server)
//   expiresAt     Timestamp (createdAt + 24 h) – read/write is refused after this (see firestore.rules)
//   players       { p1: { name }, p2: { name }, … }       host only
//   nextPlayerId  number                                   host only
//   scores        { p1h1: 3, p2h7: 5, … }                  ONE FIELD PER CELL -> no lost updates
//   members       { <uid>: true }                          everyone who joined
//   finishedAt    Timestamp (server), set when finished
//
// Everything Firebase is imported lazily so the normal offline game keeps its small bundle.

import { HOLE_COUNT, MAX_HITS } from './constants'

export const GAME_TTL_MS = 24 * 60 * 60 * 1000
export const MAX_PLAYERS = 8
export const CODE_LENGTH = 8
// no 0/O/1/I/L to avoid look-alikes when someone types the code
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
const DEVICE_KEY = 'mcbern.live.device'

let modulesPromise = null
function loadFs() {
  if (!modulesPromise) {
    modulesPromise = Promise.all([import('./firebaseDb'), import('firebase/firestore')]).then(([d, fs]) => ({
      db: d.db,
      ...fs,
    }))
  }
  return modulesPromise
}

export function generateCode() {
  const bytes = new Uint8Array(CODE_LENGTH)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join('')
}

/** Accepts "abcd-efgh", " ABCD EFGH " or a pasted link and returns the clean 8 char code (or ''). */
export function normalizeCode(input) {
  let s = String(input || '')
  const m = s.match(/\/(?:join|live)\/([A-Za-z0-9-]+)/)
  if (m) s = m[1]
  s = s.toUpperCase().replace(/[^A-Z0-9]/g, '')
  return s.length === CODE_LENGTH ? s : ''
}

export function formatCode(code) {
  return code ? `${code.slice(0, 4)}-${code.slice(4)}` : ''
}

export function joinUrl(code) {
  return `${location.origin}/join/${code}`
}

export const playerKey = (id) => `p${id}`
export const cellKey = (id, hole) => `p${id}h${hole}`

/**
 * Who am I? Prefers the signed-in Firebase user (real or anonymous). If anonymous sign-in is
 * not enabled in the project yet, falls back to a random per-device id so the feature still
 * works while the Firestore rules are open. With the rules from firestore.rules (auth required)
 * the fallback is rejected, i.e. Anonymous sign-in must be enabled for production use.
 */
export async function ensureActor() {
  const [{ auth }, fa] = await Promise.all([import('./firebaseAuth'), import('firebase/auth')])
  await auth.authStateReady()
  if (auth.currentUser) {
    return { uid: auth.currentUser.uid, anonymous: auth.currentUser.isAnonymous, via: 'auth' }
  }
  try {
    const cred = await fa.signInAnonymously(auth)
    return { uid: cred.user.uid, anonymous: true, via: 'auth' }
  } catch (err) {
    if (err?.code === 'auth/admin-restricted-operation' || err?.code === 'auth/operation-not-allowed') {
      const b = new Uint8Array(10)
      crypto.getRandomValues(b)
      let id = 'd' + Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')
      try {
        id = localStorage.getItem(DEVICE_KEY) || id
        localStorage.setItem(DEVICE_KEY, id)
      } catch {
        /* private mode: id lives for this session only */
      }
      return { uid: id, anonymous: true, via: 'device' }
    }
    throw err
  }
}

export async function createGame(names, uid) {
  const fs = await loadFs()
  const players = {}
  names.forEach((n, i) => {
    players[playerKey(i + 1)] = { name: n }
  })
  const now = Date.now()
  let lastErr = null
  for (let attempt = 0; attempt < 4; attempt++) {
    const code = generateCode()
    try {
      // The doc id is the code. If it already exists, create is refused by the rules -> try another code.
      await fs.setDoc(fs.doc(fs.db, 'liveGames', code), {
        hostUid: uid,
        status: 'open',
        createdAt: fs.serverTimestamp(),
        expiresAt: fs.Timestamp.fromMillis(now + GAME_TTL_MS),
        players,
        nextPlayerId: names.length + 1,
        scores: {},
        members: { [uid]: true },
        v: 1,
      })
      return code
    } catch (err) {
      lastErr = err
      if (err?.code !== 'permission-denied') break
    }
  }
  if (lastErr?.code === 'permission-denied') {
    throw new Error(
      'Gemeinsame Spiele sind auf dieser Version noch nicht freigeschaltet (Firestore-Regeln bzw. anonyme Anmeldung fehlen).',
    )
  }
  throw lastErr
}

/** Subscribe to the game. Calls onSnap(data|null, meta) – data is null if the doc does not exist. */
export async function subscribe(code, onSnap, onError) {
  const fs = await loadFs()
  return fs.onSnapshot(
    fs.doc(fs.db, 'liveGames', code),
    { includeMetadataChanges: true },
    (snap) => {
      onSnap(snap.exists() ? snap.data({ serverTimestamps: 'estimate' }) : null, {
        fromCache: snap.metadata.fromCache,
        pending: snap.metadata.hasPendingWrites,
      })
    },
    onError,
  )
}

async function update(code, build) {
  const fs = await loadFs()
  const ref = fs.doc(fs.db, 'liveGames', code)
  // NOT awaited by callers when offline: updateDoc settles only once the server confirms.
  return fs.updateDoc(ref, ...build(fs))
}

export function joinGame(code, uid) {
  return update(code, () => [`members.${uid}`, true])
}

/** One cell = one field path, so two people scoring different cells never overwrite each other. */
export function setCell(code, playerId, hole, hits) {
  if (!(hole >= 1 && hole <= HOLE_COUNT)) return Promise.resolve()
  const key = `scores.${cellKey(playerId, hole)}`
  if (hits == null) return update(code, (fs) => [key, fs.deleteField()])
  const v = Math.min(MAX_HITS, Math.max(1, Math.round(Number(hits))))
  return update(code, () => [key, v])
}

export function addPlayer(code, id, name) {
  return update(code, () => [`players.${playerKey(id)}`, { name }, 'nextPlayerId', id + 1])
}

export function removePlayer(code, id) {
  return update(code, (fs) => {
    const args = [`players.${playerKey(id)}`, fs.deleteField()]
    for (let h = 1; h <= HOLE_COUNT; h++) args.push(`scores.${cellKey(id, h)}`, fs.deleteField())
    return args
  })
}

export function renamePlayer(code, id, name) {
  return update(code, () => [`players.${playerKey(id)}.name`, name])
}

export function removeMember(code, uid) {
  return update(code, (fs) => [`members.${uid}`, fs.deleteField()])
}

export function setStatus(code, status) {
  return update(code, (fs) => [
    'status',
    status,
    'finishedAt',
    status === 'finished' ? fs.serverTimestamp() : fs.deleteField(),
  ])
}

export async function deleteGame(code) {
  const fs = await loadFs()
  return fs.deleteDoc(fs.doc(fs.db, 'liveGames', code))
}

export function friendlyError(err) {
  const c = err?.code || ''
  if (c === 'permission-denied') return 'Nicht erlaubt: Das Spiel ist beendet, abgelaufen oder existiert nicht.'
  if (c === 'unavailable' || c === 'auth/network-request-failed') return 'Keine Verbindung. Bitte Internet prüfen.'
  if (c === 'auth/admin-restricted-operation') return 'Anonyme Anmeldung ist noch nicht aktiviert.'
  return err?.message || 'Unbekannter Fehler.'
}
