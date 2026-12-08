import { defineStore } from 'pinia'
import { isAdmin as fetchIsAdmin } from '../lib/tournaments'

const MODE_KEY = 'mcbern.minigolf.tournamentMode.v1'

function loadMode() {
  try {
    const v = JSON.parse(localStorage.getItem(MODE_KEY) || 'null')
    if (v && typeof v.id === 'string') return v
  } catch {
    /* ignore */
  }
  return null
}

/**
 * Tournament mode + admin flag. Kept separate from the game store so the tournament
 * feature merges without touching game.js: a game played while `mode` is set is offered
 * for submission (and submitted automatically when the player is recognised) on the
 * ranking page.
 */
export const useTournamentStore = defineStore('tournament', {
  state: () => ({
    mode: loadMode(), // { id, name, displayName, uid, startedAt }
    adminUid: null,
    admin: false,
  }),
  getters: {
    active: (s) => Boolean(s.mode),
  },
  actions: {
    startMode({ id, name, displayName, uid }) {
      this.mode = { id, name, displayName, uid, startedAt: Date.now() }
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
    async loadAdmin(uid) {
      if (!uid) {
        this.admin = false
        this.adminUid = null
        return false
      }
      if (this.adminUid === uid) return this.admin
      this.admin = await fetchIsAdmin(uid)
      this.adminUid = uid
      return this.admin
    },
  },
})
