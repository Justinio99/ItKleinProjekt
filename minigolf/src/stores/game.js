import { defineStore } from 'pinia'
import { HOLE_COUNT, MAX_HITS } from '../lib/constants'

const STORAGE_KEY = 'mcbern.minigolf.game.v2'
const LEGACY_KEY = 'users' // key used by the Vue 2 app

function emptyHits() {
  return Array.from({ length: HOLE_COUNT }, () => 0)
}
function emptyPlayed() {
  return Array.from({ length: HOLE_COUNT }, () => false)
}

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const data = JSON.parse(raw)
      if (data && Array.isArray(data.players)) return { ...data, startedAt: validIso(data.startedAt) }
    }
    // Migrate a game saved by the old app, if there is one.
    const legacy = JSON.parse(localStorage.getItem(LEGACY_KEY) || 'null')
    if (Array.isArray(legacy) && legacy.length) {
      return {
        players: legacy.map((u, i) => ({
          id: i + 1,
          name: u.name || `Spieler ${i + 1}`,
          hits: emptyHits().map((_, h) => Number(u.track?.[h]?.hits) || 0),
          played: emptyPlayed().map((_, h) => Boolean(u.track?.[h]?.played)),
        })),
        currentHole: 1,
        startedAt: null, // unknown for games migrated from the old app
      }
    }
  } catch {
    /* corrupt storage: start fresh */
  }
  return { players: [], currentHole: 1, startedAt: null }
}

function validIso(v) {
  return typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : null
}

export function playerTotal(player, upToHole = HOLE_COUNT) {
  let sum = 0
  for (let h = 0; h < upToHole; h++) if (player.played[h]) sum += player.hits[h]
  return sum
}

export const useGameStore = defineStore('game', {
  state: () => ({
    ...load(),
  }),
  getters: {
    hasGame: (s) => s.players.length > 0,
    playerCount: (s) => s.players.length,
    isHoleComplete: (s) => (hole) =>
      s.players.length > 0 && s.players.every((p) => p.played[hole - 1]),
    isGameComplete(s) {
      if (!s.players.length) return false
      for (let h = 1; h <= HOLE_COUNT; h++) if (!this.isHoleComplete(h)) return false
      return true
    },
    playedHolesCount: (s) => {
      let n = 0
      for (let h = 1; h <= HOLE_COUNT; h++) {
        if (s.players.length && s.players.every((p) => p.played[h - 1])) n++
      }
      return n
    },
    /** First hole (1-based) that is not fully scored, or 18 if all are done. */
    firstOpenHole() {
      for (let h = 1; h <= HOLE_COUNT; h++) if (!this.isHoleComplete(h)) return h
      return HOLE_COUNT
    },
    /** Ranking sorted by total (ascending = better), with shared ranks for ties. */
    ranking: (s) => {
      const list = s.players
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
    /** Sets or clears (null) a player's handicap for the Netto ranking. */
    setHandicap(playerId, handicap) {
      const p = this.players.find((x) => x.id === playerId)
      if (!p) return
      p.handicap = typeof handicap === 'number' && Number.isFinite(handicap) ? handicap : null
      this.persist()
    },
    persist() {
      try {
        localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({ players: this.players, currentHole: this.currentHole, startedAt: this.startedAt }),
        )
      } catch {
        /* storage unavailable (private mode) */
      }
    },
    /** @param {(string|{name: string, handicap?: number|null})[]} names */
    startGame(names) {
      this.players = names.map((entry, i) => {
        const name = typeof entry === 'string' ? entry : entry?.name
        const hcp = typeof entry === 'object' && entry ? entry.handicap : null
        return {
          id: i + 1,
          name: (name || '').trim() || `Spieler ${i + 1}`,
          // Optional handicap for the Netto ranking (manual entry in setup, or own computed handicap).
          handicap: typeof hcp === 'number' && Number.isFinite(hcp) ? hcp : null,
          hits: emptyHits(),
          played: emptyPlayed(),
        }
      })
      this.currentHole = 1
      this.startedAt = new Date().toISOString()
      try {
        localStorage.removeItem(LEGACY_KEY)
      } catch {
        /* ignore */
      }
      this.persist()
    },
    resetGame() {
      this.players = []
      this.currentHole = 1
      this.startedAt = null
      try {
        localStorage.removeItem(STORAGE_KEY)
        localStorage.removeItem(LEGACY_KEY)
      } catch {
        /* ignore */
      }
    },
    setHole(hole) {
      this.currentHole = Math.min(HOLE_COUNT, Math.max(1, hole))
      this.persist()
    },
    setScore(playerId, hole, hits) {
      const p = this.players.find((x) => x.id === playerId)
      if (!p) return
      const v = Math.min(MAX_HITS, Math.max(1, Number(hits)))
      p.hits[hole - 1] = v
      p.played[hole - 1] = true
      this.persist()
    },
    clearScore(playerId, hole) {
      const p = this.players.find((x) => x.id === playerId)
      if (!p) return
      p.hits[hole - 1] = 0
      p.played[hole - 1] = false
      this.persist()
    },
    /**
     * Returns the players of this game in the exact shape the old app stored in
     * Firestore (playedGames/{uid}/{uid}/{doc}.playedGame), so old statistics keep working.
     */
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
