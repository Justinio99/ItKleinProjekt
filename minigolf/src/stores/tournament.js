import { defineStore } from 'pinia'

const MODE_KEY = 'mcbern.minigolf.tournamentMode.v2'

function loadMode() {
  try {
    const v = JSON.parse(localStorage.getItem(MODE_KEY) || 'null')
    if (v && typeof v.id === 'string') return v
  } catch {
    /* ignore */
  }
  return null
}

function freshTracking() {
  return { holeTimes: Array(18).fill(0), playStart: 0, finishedAt: 0, edited: false }
}

let tracked = false

/**
 * Tournament mode (a game played for a tournament). Kept separate from the game store so the
 * feature merges without touching game.js. While the mode is active, `trackGame()` records
 * (a) a timestamp per hole (ms) and (b) whether scores were changed after the round was
 * complete. Both feed the plausibility check on submit (soft, client-side).
 * Roles live in stores/role.js.
 */
export const useTournamentStore = defineStore('tournament', {
  state: () => ({
    mode: loadMode(), // { id, name, displayName, uid, startedAt, holeTimes[18], playStart, finishedAt, edited }
  }),
  getters: {
    active: (s) => Boolean(s.mode),
  },
  actions: {
    startMode({ id, name, displayName, uid }) {
      this.mode = { id, name, displayName, uid, startedAt: Date.now(), ...freshTracking() }
      this.persist()
    },
    endMode() {
      this.mode = null
      this.persist()
    },
    persist() {
      try {
        if (this.mode) localStorage.setItem(MODE_KEY, JSON.stringify(this.mode))
        else localStorage.removeItem(MODE_KEY)
      } catch {
        /* ignore */
      }
    },
    /** Subscribes (once) to the game store's score actions. */
    trackGame(game) {
      if (tracked) return
      tracked = true
      game.$onAction(({ name, args, after }) => {
        if (!this.mode) return
        if (name === 'startGame') {
          after(() => {
            Object.assign(this.mode, freshTracking())
            this.persist()
          })
          return
        }
        if (name !== 'setScore' && name !== 'clearScore') return
        const wasComplete = game.isGameComplete
        after(() => {
          if (!this.mode) return
          const now = Date.now()
          if (wasComplete) {
            this.mode.edited = true
          } else if (name === 'setScore') {
            const h = Number(args[1]) - 1
            if (!this.mode.playStart) this.mode.playStart = now
            if (h >= 0 && h < 18 && !this.mode.holeTimes[h]) this.mode.holeTimes[h] = now
            if (game.isGameComplete) this.mode.finishedAt = now
          }
          this.persist()
        })
      })
    },
  },
})
