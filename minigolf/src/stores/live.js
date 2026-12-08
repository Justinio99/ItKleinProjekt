// Pinia store for a shared live game. It exposes the SAME interface as the local game store
// (players, currentHole, setScore, ranking, …) so PlayView and RankingView work for both.
import { defineStore } from 'pinia'
import { HOLE_COUNT, MAX_HITS } from '../lib/constants'
import { playerTotal } from './game'
import * as live from '../lib/live'
import { trackFeature } from './badges'

const POINTER_KEY = 'mcbern.minigolf.live.v1'
const SAVED_KEY = 'mcbern.minigolf.live.saved.v1'

function readPointer() {
  try {
    const v = JSON.parse(localStorage.getItem(POINTER_KEY) || 'null')
    return v && typeof v.code === 'string' ? v.code : null
  } catch {
    return null
  }
}
function writePointer(code) {
  try {
    if (code) localStorage.setItem(POINTER_KEY, JSON.stringify({ code }))
    else localStorage.removeItem(POINTER_KEY)
  } catch {
    /* ignore */
  }
}
function readSaved(code) {
  try {
    return JSON.parse(localStorage.getItem(SAVED_KEY) || '{}')[code] === true
  } catch {
    return false
  }
}
function writeSaved(code) {
  try {
    const all = JSON.parse(localStorage.getItem(SAVED_KEY) || '{}')
    all[code] = true
    localStorage.setItem(SAVED_KEY, JSON.stringify(all))
  } catch {
    /* ignore */
  }
}

// Non-reactive handles
let unsub = null
let readyPromise = null
let writeQueue = Promise.resolve()
let tick = null
let nextIdHint = 0
const CONNECT_TIMEOUT_MS = 12000

export const useLiveStore = defineStore('live', {
  state: () => ({
    code: readPointer(),
    uid: null,
    data: null, // raw Firestore document
    status: 'idle', // idle | connecting | ready | missing | error
    error: '',
    notice: '',
    currentHole: 1,
    fromCache: false,
    pending: false,
    online: typeof navigator === 'undefined' ? true : navigator.onLine,
    now: Date.now(),
    saved: false,
    viaDevice: false, // true while anonymous sign-in is unavailable (fallback id)
  }),
  getters: {
    hasGame: (s) => Boolean(s.data),
    isHost: (s) => Boolean(s.data && s.uid && s.data.hostUid === s.uid),
    isMember: (s) => Boolean(s.data && s.uid && s.data.members && s.data.members[s.uid]),
    memberCount: (s) => (s.data?.members ? Object.keys(s.data.members).length : 0),
    expiresAtMs: (s) => (s.data?.expiresAt?.toMillis ? s.data.expiresAt.toMillis() : null),
    isExpired() {
      return this.expiresAtMs != null && this.expiresAtMs <= this.now
    },
    isFinished: (s) => s.data?.status === 'finished',
    readOnly() {
      return this.isFinished || this.isExpired
    },
    joinUrl: (s) => (s.code ? live.joinUrl(s.code) : ''),
    /** 'live' | 'syncing' | 'offline' */
    connection: (s) => {
      if (!s.online || s.fromCache) return 'offline'
      return s.pending ? 'syncing' : 'live'
    },
    players: (s) => {
      const src = s.data?.players || {}
      const scores = s.data?.scores || {}
      return Object.keys(src)
        .map((k) => Number(k.slice(1)))
        .filter((id) => Number.isInteger(id) && id > 0)
        .sort((a, b) => a - b)
        .map((id) => {
          const hits = []
          const played = []
          for (let h = 1; h <= HOLE_COUNT; h++) {
            const v = Number(scores[live.cellKey(id, h)])
            const ok = Number.isFinite(v) && v >= 1
            hits.push(ok ? Math.min(MAX_HITS, v) : 0)
            played.push(ok)
          }
          return { id, name: src[live.playerKey(id)]?.name || `Spieler ${id}`, hits, played }
        })
    },
    playerCount() {
      return this.players.length
    },
    isHoleComplete() {
      const list = this.players
      return (hole) => list.length > 0 && list.every((p) => p.played[hole - 1])
    },
    isGameComplete() {
      if (!this.players.length) return false
      for (let h = 1; h <= HOLE_COUNT; h++) if (!this.isHoleComplete(h)) return false
      return true
    },
    playedHolesCount() {
      let n = 0
      for (let h = 1; h <= HOLE_COUNT; h++) if (this.isHoleComplete(h)) n++
      return n
    },
    firstOpenHole() {
      for (let h = 1; h <= HOLE_COUNT; h++) if (!this.isHoleComplete(h)) return h
      return HOLE_COUNT
    },
    ranking() {
      const list = this.players
        .map((p) => ({ id: p.id, name: p.name, result: playerTotal(p), player: p }))
        .sort((a, b) => a.result - b.result)
      let rank = 0
      return list.map((entry, i) => {
        if (i === 0 || entry.result !== list[i - 1].result) rank = i + 1
        return { ...entry, rank }
      })
    },
  },
  actions: {
    /** Subscribe to a game. Resolves with the first snapshot, rejects if not found / no connection. */
    connect(code) {
      if (this.code === code && unsub && readyPromise) return readyPromise
      this.stopListening()
      nextIdHint = 0
      this.code = code
      this.data = null
      this.status = 'connecting'
      this.error = ''
      this.currentHole = 1
      this.saved = readSaved(code)
      this._startClock()
      readyPromise = new Promise((resolve, reject) => {
        let settled = false
        const done = (fn, v) => {
          if (settled) return
          settled = true
          clearTimeout(timer)
          fn(v)
        }
        const fail = (message, status = 'error') => {
          this.status = status
          this.error = message
          this.stopListening()
          done(reject, new Error(message))
        }
        const timer = setTimeout(
          () => fail('Keine Verbindung zum Spiel. Bitte Internet prüfen und erneut versuchen.'),
          CONNECT_TIMEOUT_MS,
        )
        ;(async () => {
          try {
            const actor = await live.ensureActor()
            this.uid = actor.uid
            this.viaDevice = actor.via === 'device'
            const off = await live.subscribe(
              code,
              (data, meta) => {
                this.fromCache = meta.fromCache
                this.pending = meta.pending
                if (!data) {
                  // Offline without a cached copy also reports "missing" from cache: wait for the server.
                  if (meta.fromCache) return
                  this.data = null
                  fail('Dieses Spiel existiert nicht (mehr).', 'missing')
                  return
                }
                this.data = data
                if (Object.keys(data.members || {}).length >= 3) trackFeature('qr_crowd')
                this.status = 'ready'
                this.currentHole = Math.min(HOLE_COUNT, Math.max(1, this.currentHole))
                writePointer(code)
                done(resolve, data)
              },
              (err) => {
                if (err?.code === 'permission-denied') fail('Dieses Spiel existiert nicht (mehr) oder ist abgelaufen.', 'missing')
                else this.error = live.friendlyError(err)
              },
            )
            if (this.status === 'error' || this.status === 'missing') off()
            else unsub = off
          } catch (err) {
            fail(live.friendlyError(err))
          }
        })()
      })
      // avoid "unhandled rejection" noise; callers handle it
      readyPromise.catch(() => {})
      return readyPromise
    },
    stopListening() {
      if (unsub) {
        unsub()
        unsub = null
      }
      readyPromise = null
    },
    _startClock() {
      if (tick || typeof window === 'undefined') return
      tick = setInterval(() => {
        this.now = Date.now()
      }, 30000)
      window.addEventListener('online', () => (this.online = true))
      window.addEventListener('offline', () => (this.online = false))
    },
    /** Leave the game on this device (the game itself keeps running for the others). */
    leave() {
      this.stopListening()
      this.code = null
      this.data = null
      this.status = 'idle'
      this.error = ''
      this.notice = ''
      this.currentHole = 1
      writePointer(null)
    },
    /** Host: create a new game from player names. Resolves with the join code. */
    async create(names) {
      const actor = await live.ensureActor()
      const code = await live.createGame(names, actor.uid)
      this.stopListening()
      this.uid = actor.uid
      this.code = code
      this.data = null
      writePointer(code)
      await this.connect(code)
      return code
    },
    async join() {
      if (!this.code) return
      const actor = await live.ensureActor()
      this.uid = actor.uid
      if (!this.isMember) await live.joinGame(this.code, actor.uid)
    },
    _enqueue(fn) {
      // Keep the order of the user's actions. Firestore applies them to the local cache
      // immediately (UI updates at once, even offline) and syncs later.
      writeQueue = writeQueue.then(async () => {
        try {
          const p = fn()
          p.catch((err) => this._writeFailed(err))
        } catch (err) {
          this._writeFailed(err)
        }
      })
      return writeQueue
    },
    _writeFailed(err) {
      this.notice =
        err?.code === 'permission-denied'
          ? 'Änderung abgelehnt (Spiel beendet oder abgelaufen).'
          : 'Änderung konnte nicht gespeichert werden: ' + live.friendlyError(err)
    },
    _guardEdit() {
      if (!this.code || this.readOnly) return false
      return true
    },
    setHole(hole) {
      this.currentHole = Math.min(HOLE_COUNT, Math.max(1, hole))
    },
    setScore(playerId, hole, hits) {
      if (!this._guardEdit()) return
      const v = Math.min(MAX_HITS, Math.max(1, Number(hits)))
      this._ensureMember()
      this._enqueue(() => live.setCell(this.code, playerId, hole, v))
    },
    clearScore(playerId, hole) {
      if (!this._guardEdit()) return
      this._ensureMember()
      this._enqueue(() => live.setCell(this.code, playerId, hole, null))
    },
    _ensureMember() {
      // After a login/logout the uid changes: silently re-join before the first write.
      if (this.uid && !this.isMember) this._enqueue(() => live.joinGame(this.code, this.uid))
    },
    addPlayer(name) {
      const n = (name || '').trim().slice(0, 20)
      if (!n || !this.isHost || this.readOnly || this.players.length >= live.MAX_PLAYERS) return
      const base = Number(this.data?.nextPlayerId) || Math.max(0, ...this.players.map((p) => p.id)) + 1
      // reserve the id locally so a quick second tap does not reuse it
      const id = Math.max(base, nextIdHint)
      nextIdHint = id + 1
      this._enqueue(() => live.addPlayer(this.code, id, n))
    },
    removePlayer(id) {
      if (!this.isHost || this.readOnly || this.players.length <= 1) return
      this._enqueue(() => live.removePlayer(this.code, id))
    },
    finish() {
      if (!this.isHost || this.isFinished) return
      this._enqueue(() => live.setStatus(this.code, 'finished'))
    },
    reopen() {
      if (!this.isHost || !this.isFinished || this.isExpired) return
      this._enqueue(() => live.setStatus(this.code, 'open'))
    },
    async removeGame() {
      const code = this.code
      this.leave()
      if (code) await live.deleteGame(code)
    },
    markSaved() {
      this.saved = true
      if (this.code) writeSaved(this.code)
    },
    /** Same shape the old app stored in Firestore (playedGames/{uid}/{uid}/{doc}.playedGame). */
    toLegacyPlayers(playerId) {
      const list = playerId ? this.players.filter((p) => p.id === playerId) : this.players
      return list.map((p) => ({
        id: p.id,
        name: p.name,
        active: false,
        track: p.hits.map((hits, h) => ({ trackId: h + 1, hits, played: p.played[h] })),
      }))
    },
  },
})
