import { defineStore } from 'pinia'
import { useAuthStore } from './auth'
import { useStatsStore } from './stats'
import { track } from '../lib/analytics'
import { legacyBaseline, pendingAnnouncements } from '../lib/badges'
import {
  isFeatureKey,
  mergeUses,
  newUses,
  readGuestUses,
  sanitizeUses,
  writeGuestUses,
} from '../lib/features'

// Badge + feature-use state.
//
// Persistence (all owner-writable fields of users/{uid}, no rules change needed):
//   featureUse: { [featureKey]: epochMillis }        first use of every feature
//   badgeMeta:  { announced: {id: level}, seen: {id: level} }
//                 announced = a toast/sheet was shown, seen = the badge grid was looked at ("Neu")
// Guests (no account, also anonymous QR players) keep featureUse in localStorage; it is merged
// into the account on the next login.

const fs = () =>
  Promise.all([import('../lib/firebaseDb'), import('firebase/firestore')]).then(([{ db }, f]) => ({
    db,
    ...f,
  }))

let hydrating = null

export const useBadgesStore = defineStore('badges', {
  state: () => ({
    uid: null,
    uses: readGuestUses(), // { featureKey: epochMillis }
    hydrated: false,
    announced: null, // { id: level } | null = not baselined yet
    seen: null,
    queue: [], // pending unlock announcements [{ id, icon, title, desc, level, tierName }]
  }),
  getters: {
    ctx: (s) => ({ uses: s.uses }),
  },
  actions: {
    /** Called when the logged-in user changes (App.vue). */
    setUser(uid) {
      const next = uid || null
      if (next === this.uid) return
      this.uid = next
      this.hydrated = false
      this.announced = null
      this.seen = null
      this.queue = []
      hydrating = null
      this.uses = next ? {} : readGuestUses()
    },

    /** Merges remote data (a users/{uid} document) and the guest map into the store. */
    async hydrate(uid, userData) {
      if (!uid || uid !== this.uid) return
      const remote = sanitizeUses(userData?.featureUse)
      const guest = readGuestUses()
      const merged = mergeUses(mergeUses(remote, guest), this.uses)
      const toWrite = newUses(remote, merged)
      this.uses = merged
      const meta = userData?.badgeMeta
      if (this.announced == null && meta?.announced) this.announced = { ...meta.announced }
      if (this.seen == null && meta?.seen) this.seen = { ...meta.seen }
      this.hydrated = true
      if (Object.keys(guest).length) writeGuestUses({}) // consumed by this account
      if (Object.keys(toWrite).length) await this._writeUses(uid, toWrite)
    },

    /** Loads users/{uid} once when nobody else did (stats.load() hydrates too). */
    async ensureHydrated() {
      const uid = this.uid
      if (!uid || this.hydrated) return
      if (!hydrating) {
        hydrating = (async () => {
          try {
            const { db, doc, getDoc } = await fs()
            const snap = await getDoc(doc(db, 'users', uid))
            await this.hydrate(uid, snap.exists() ? snap.data() : {})
          } catch {
            /* offline / rules: keep the in-memory state */
          } finally {
            hydrating = null
          }
        })()
      }
      await hydrating
    },

    async _writeUses(uid, partial) {
      try {
        const { db, doc, setDoc } = await fs()
        await setDoc(doc(db, 'users', uid), { featureUse: partial }, { merge: true })
      } catch {
        /* next login/sync retries via the merge in hydrate() */
      }
    },
    async _writeMeta() {
      const uid = this.uid
      if (!uid) return
      try {
        const { db, doc, setDoc } = await fs()
        await setDoc(
          doc(db, 'users', uid),
          { badgeMeta: { announced: this.announced || {}, seen: this.seen || {} } },
          { merge: true },
        )
      } catch {
        /* not critical */
      }
    },

    /**
     * Records the FIRST use of a feature (no-op afterwards). Logged-in: users/{uid}.featureUse,
     * guests: localStorage. A newly recorded feature may unlock badges → toast (queued).
     */
    async trackFeature(key) {
      if (!isFeatureKey(key)) return
      if (this.uses[key] != null) return
      const auth = useAuthStore()
      const uid = auth.user?.uid || null
      if (uid && uid !== this.uid) this.setUser(uid)
      if (!uid) {
        if (this.uid) this.setUser(null)
        this.uses = { ...this.uses, [key]: Date.now() }
        writeGuestUses(this.uses)
        track('feature_first_use', { feature: key })
        return
      }
      await this.ensureHydrated()
      if (this.uses[key] != null) return
      const at = Date.now()
      this.uses = { ...this.uses, [key]: at }
      track('feature_first_use', { feature: key })
      await this._writeUses(uid, { [key]: at })
      await this.evaluate()
    },

    /** Profile completeness (name + verified e-mail + club display name) → 'profile_complete'. */
    checkProfile(profile) {
      const p = profile || {}
      const verified = Boolean(useAuthStore().user?.emailVerified)
      if (p.firstname?.trim() && p.lastname?.trim() && verified && p.clubDisplayName?.trim()) {
        return this.trackFeature('profile_complete')
      }
    },

    /**
     * First evaluation for a user without badgeMeta: whatever the legacy badges already showed
     * counts as announced + seen, so only genuinely new badges are announced.
     */
    ensureBaseline(games) {
      if (this.announced != null && this.seen != null) return false
      const base = legacyBaseline(games, this.ctx)
      if (this.announced == null) this.announced = { ...base }
      if (this.seen == null) this.seen = { ...base }
      this._writeMeta()
      return true
    },

    /** Looks for badges above the announced level and queues them (stats must be loaded). */
    async evaluate() {
      const stats = useStatsStore()
      if (!this.uid) return
      if (!stats.loaded) {
        if (stats.loading) return
        await stats.load()
        return // load() calls evaluate() again once the games are in
      }
      this.ensureBaseline(stats.games)
      const fresh = pendingAnnouncements(stats.games, this.ctx, this.announced)
      const queued = new Set(this.queue.map((q) => `${q.id}:${q.level}`))
      for (const b of fresh) if (!queued.has(`${b.id}:${b.level}`)) this.queue.push(b)
    },

    /** Marks announcements as shown (toast displayed / unlock sheet opened) and persists. */
    markAnnounced(list) {
      if (!list?.length) return
      const next = { ...(this.announced || {}) }
      for (const b of list) next[b.id] = Math.max(next[b.id] || 0, b.level)
      this.announced = next
      this.queue = this.queue.filter((q) => (next[q.id] || 0) < q.level)
      list.forEach((b) => track('badge_unlocked', { badge_id: b.id, level: b.level }))
      this._writeMeta()
    },

    /** Grid was viewed: everything unlocked so far loses its "Neu" marker. */
    markSeen(states) {
      if (!this.uid || !states?.length) return
      const next = { ...(this.seen || {}) }
      let changed = false
      for (const b of states) {
        if (b.level > (next[b.id] || 0)) {
          next[b.id] = b.level
          changed = true
        }
      }
      if (!changed) return
      this.seen = next
      this._writeMeta()
    },
  },
})

/** The app-wide helper: `trackFeature('share_image')` – safe to call anywhere, never throws. */
export function trackFeature(key) {
  try {
    return useBadgesStore().trackFeature(key).catch(() => {})
  } catch {
    return Promise.resolve()
  }
}
