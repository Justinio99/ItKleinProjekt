import { defineStore } from 'pinia'
import { useAuthStore } from './auth'
import { normalizeGame, computeStats, toPublicStats } from '../lib/stats'
import { badgeStates, diffAfterSave } from '../lib/badges'
import { track } from '../lib/analytics'
import { holeCounts } from '../lib/holes'

export function isPermissionDenied(err) {
  const code = String(err?.code || '')
  return code.includes('permission-denied') || /missing or insufficient permissions/i.test(err?.message || '')
}

const fs = () =>
  Promise.all([import('../lib/firebaseDb'), import('firebase/firestore')]).then(([{ db }, f]) => ({
    db,
    ...f,
  }))

function defaultDisplayName(profile) {
  const first = (profile?.firstname || '').trim()
  const last = (profile?.lastname || '').trim()
  if (!first) return ''
  return last ? `${first} ${last[0]}.` : first
}

export const useStatsStore = defineStore('stats', {
  state: () => ({
    uid: null,
    games: [], // normalised, sorted by date asc
    loaded: false,
    loading: false,
    error: '',
    profile: { clubOptIn: false, clubDisplayName: '', firstname: '', lastname: '' },
    club: [], // publicStats docs: { uid, displayName, rounds, avg, best, holeAvg, aces, updatedAt }
    clubLoaded: false,
    clubError: '',
    clubLocked: false, // publicStats not readable yet (rules for it not deployed)
    noHoleCounts: false, // live rules do not know holeN/holeAces yet (Bahn-Infos)
    clubPending: false, // preference saved, but publicStats write was denied
    lastSave: null, // result of diffAfterSave() for the unlock overlay
  }),
  getters: {
    stats: (s) => computeStats(s.games),
    badges: (s) => badgeStates(s.games),
    unlockedCount() {
      return this.badges.filter((b) => b.unlocked).length
    },
    suggestedDisplayName: (s) => s.profile.clubDisplayName || defaultDisplayName(s.profile),
  },
  actions: {
    reset() {
      this.$reset()
    },
    async ensureUser() {
      const auth = useAuthStore()
      await auth.ready()
      const uid = auth.user?.uid || null
      if (uid !== this.uid) {
        this.$reset()
        this.uid = uid
      }
      return uid
    },
    async load(force = false) {
      const uid = await this.ensureUser()
      if (!uid || (this.loaded && !force) || this.loading) return
      this.loading = true
      this.error = ''
      try {
        const { db, collection, getDocs, doc, getDoc } = await fs()
        const [snap, userSnap] = await Promise.all([
          getDocs(collection(db, 'playedGames', uid, uid)),
          getDoc(doc(db, 'users', uid)).catch(() => null),
        ])
        this.games = snap.docs
          .map((d) => normalizeGame(d.id, d.data()))
          .filter((g) => g.date && !Number.isNaN(g.date.getTime()))
          .sort((a, b) => a.date - b.date)
        const u = userSnap?.exists?.() ? userSnap.data() : {}
        this.profile = {
          clubOptIn: Boolean(u.clubOptIn),
          clubDisplayName: u.clubDisplayName || '',
          firstname: u.firstname || '',
          lastname: u.lastname || '',
        }
        this.loaded = true
      } catch (err) {
        if (!(await useAuthStore().handleSessionError(err)))
          this.error = 'Resultate konnten nicht geladen werden.'
      } finally {
        this.loading = false
      }
    },
    /**
     * Saves one player's round (same path/fields as the original app) and returns what
     * changed: new badges, new personal best, new per-hole records.
     */
    async saveGame(playedGame, caclHits) {
      const uid = await this.ensureUser()
      if (!uid) throw new Error('Nicht eingeloggt.')
      if (!this.loaded) await this.load()
      const { db, addDoc, collection, serverTimestamp } = await fs()
      try {
        // playedGames/{uid}/{uid}/{autoId}
        const ref = await addDoc(collection(db, 'playedGames', uid, uid), {
          playedGame,
          caclHits,
          userId: uid,
          createdAt: serverTimestamp(),
        })
        const game = normalizeGame(ref.id, { playedGame, caclHits, createdAt: new Date() })
        const diff = diffAfterSave(this.games, game)
        this.games = [...this.games, game]
        this.lastSave = diff
        diff.newBadges.forEach((b) => track('badge_unlocked', { badge_id: b.id }))
        if (diff.newBest) track('personal_best')
        if (this.profile.clubOptIn) this.syncPublic().catch(() => {})
        return diff
      } catch (err) {
        await useAuthStore().handleSessionError(err)
        throw err
      }
    },
    clearLastSave() {
      this.lastSave = null
    },
    /** Opt in/out of the club leaderboard. Out = public doc is deleted. */
    async setClubOptIn(enabled, displayName) {
      const uid = await this.ensureUser()
      if (!uid) return
      const name = String(displayName || '').trim().slice(0, 30)
      const { db, doc, setDoc, deleteDoc } = await fs()
      try {
        await setDoc(
          doc(db, 'users', uid),
          { clubOptIn: Boolean(enabled), clubDisplayName: name },
          { merge: true },
        )
        this.profile = { ...this.profile, clubOptIn: Boolean(enabled), clubDisplayName: name }
        // The preference lives in users/{uid} (owner-only, always allowed). The public
        // aggregate may be blocked until the publicStats rules ship -> remember as pending.
        try {
          if (enabled) await this.syncPublic()
          else await deleteDoc(doc(db, 'publicStats', uid))
          this.clubPending = false
          if (enabled) this.clubLocked = false
        } catch (err) {
          if (!isPermissionDenied(err)) throw err
          this.clubPending = Boolean(enabled)
          this.clubLocked = true
        }
        track('club_optin', { enabled: Boolean(enabled) })
        if (this.clubLoaded) await this.loadClub(true)
      } catch (err) {
        await useAuthStore().handleSessionError(err)
        throw err
      }
    },
    /** Writes the aggregated, public stats doc publicStats/{uid} (no raw games). */
    async syncPublic() {
      if (!this.uid || !this.profile.clubOptIn) return
      const { db, doc, setDoc, serverTimestamp } = await fs()
      const base = {
        ...toPublicStats(this.stats, this.profile.clubDisplayName || this.suggestedDisplayName || 'Mitglied'),
        updatedAt: serverTimestamp(),
      }
      const ref = doc(db, 'publicStats', this.uid)
      if (this.noHoleCounts) return setDoc(ref, base)
      // Bahn-Infos: per-hole play/ace counters (aggregates only). Rules deployed before this
      // feature reject the extra fields -> remember that and write the legacy shape.
      try {
        await setDoc(ref, { ...base, ...holeCounts(this.games) })
      } catch (err) {
        if (!isPermissionDenied(err)) throw err
        this.noHoleCounts = true
        await setDoc(ref, base)
      }
    },
    async loadClub(force = false) {
      if (this.clubLoaded && !force) return
      this.clubError = ''
      try {
        const { db, collection, getDocs } = await fs()
        const snap = await getDocs(collection(db, 'publicStats'))
        this.club = snap.docs
          .map((d) => ({ uid: d.id, ...d.data() }))
          .filter((x) => x.displayName && Number(x.rounds) > 0)
        this.clubLoaded = true
        this.clubLocked = false
        // Member opted in but their public doc is missing (e.g. opted in before the rules
        // shipped): publish it now.
        const mine = this.club.find((x) => x.uid === this.uid)
        // ... or it predates the per-hole counters (Bahn-Infos): refresh it once.
        if (
          this.profile.clubOptIn &&
          (!mine || (this.loaded && !mine.holeN && !this.noHoleCounts))
        ) {
          await this.syncPublic().catch(() => {})
        }
      } catch (err) {
        if (await useAuthStore().handleSessionError(err)) return
        if (isPermissionDenied(err)) {
          this.clubLocked = true
          this.club = []
        } else {
          this.clubError = 'Klub-Rangliste konnte nicht geladen werden.'
        }
      }
    },
  },
})
