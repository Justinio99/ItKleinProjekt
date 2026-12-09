import { defineStore } from 'pinia'
import {
  createSession,
  normalizeHoles,
  normalizeTarget,
  readPractice,
  writePractice,
} from '../lib/practice'

// Trainingsmodus state – local-first (localStorage), works fully offline and never touches
// Firestore. The «Trainingsfleiss» badge derives its session count from the `practice` feature
// keys in featureUse (see ../lib/practiceBadges.js), so the badge grid needs no extra wiring.

const CURRENT_KEY = 'mcbern.practice.currentHole'

export const usePracticeStore = defineStore('practice', {
  state: () => ({
    data: readPractice(),
    currentHole: null, // hole shown on the practice screen (kept in sessionStorage across reloads)
  }),
  getters: {
    active: (s) => s.data.active,
    hasActive: (s) => Boolean(s.data.active),
    /** Finished sessions, newest first. */
    history: (s) => [...s.data.sessions].reverse(),
    lastSetup: (s) => s.data.lastSetup,
  },
  actions: {
    _persist() {
      writePractice(this.data)
    },
    /** Re-reads storage (another tab may have changed it). */
    reload() {
      this.data = readPractice()
    },

    start(holes, target) {
      const session = createSession(holes, target)
      this.data.active = session
      this.data.lastSetup = { holes: [...session.holes], target: session.target }
      this.currentHole = session.holes[0]
      this._persist()
      return session
    },

    /** Ends the running session. Sessions without attempts are discarded. Returns the finished one or null. */
    finish() {
      const a = this.data.active
      this.data.active = null
      this.currentHole = null
      let done = null
      if (a && a.attempts.length) {
        done = { ...a, endedAt: Date.now() }
        this.data.sessions = [...this.data.sessions, done]
      }
      this._persist()
      return done
    },

    discardActive() {
      this.data.active = null
      this.currentHole = null
      this._persist()
    },

    setCurrentHole(h) {
      const a = this.data.active
      if (a && a.holes.includes(h)) {
        this.currentHole = h
        try {
          sessionStorage.setItem(CURRENT_KEY, String(h))
        } catch {
          /* ignore */
        }
      }
    },
    restoreCurrentHole() {
      try {
        const h = Number(sessionStorage.getItem(CURRENT_KEY))
        if (this.data.active?.holes.includes(h)) this.currentHole = h
      } catch {
        /* ignore */
      }
    },
    /** Next selected hole (wraps around). */
    nextHole() {
      const a = this.data.active
      if (!a) return
      const i = a.holes.indexOf(this.currentHole)
      this.setCurrentHole(a.holes[(i + 1) % a.holes.length])
    },
    prevHole() {
      const a = this.data.active
      if (!a) return
      const i = a.holes.indexOf(this.currentHole)
      this.setCurrentHole(a.holes[(i - 1 + a.holes.length) % a.holes.length])
    },

    /** Adds a selected hole to the running session. */
    addHole(h) {
      const a = this.data.active
      if (!a) return
      a.holes = normalizeHoles([...a.holes, h])
      this.setCurrentHole(h)
      this._persist()
    },

    setTarget(t) {
      const a = this.data.active
      if (!a) return
      a.target = normalizeTarget(t)
      this._persist()
    },

    /** Records one attempt on the current hole. Returns { sessionAttempts, wasFirstInSession }. */
    record(strokes) {
      const a = this.data.active
      const h = this.currentHole
      if (!a || !a.holes.includes(h)) return null
      const n = Number(strokes)
      if (!Number.isInteger(n) || n < 1 || n > 7) return null
      const wasFirst = a.attempts.length === 0
      a.attempts.push({ h, s: n, t: Date.now() })
      this._persist()
      return { wasFirst, strokes: n, hole: h, target: a.target }
    },

    /** Removes the last attempt on the given hole (default: current hole). */
    undoLast(hole = this.currentHole) {
      const a = this.data.active
      if (!a) return null
      for (let i = a.attempts.length - 1; i >= 0; i--) {
        if (a.attempts[i].h === hole) {
          const [removed] = a.attempts.splice(i, 1)
          this._persist()
          return removed
        }
      }
      return null
    },

    deleteSession(id) {
      this.data.sessions = this.data.sessions.filter((s) => s.id !== id)
      this._persist()
    },

    clearHistory() {
      this.data.sessions = []
      this._persist()
    },
  },
})
