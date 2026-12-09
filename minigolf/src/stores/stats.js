import { defineStore } from 'pinia'
import { useAuthStore } from './auth'
import { normalizeGame, computeStats, toPublicStats } from '../lib/stats'
import { badgeStates, diffAfterSave } from '../lib/badges'
import { track } from '../lib/analytics'
import { useBadgesStore, trackFeature } from './badges'
import { holeCounts } from '../lib/holes'
import { isOnline, readDocs, readDoc, settleWithin, timedOut } from '../lib/offline'
import { pendingSync } from '../lib/pwa'

export function isPermissionDenied(err) {
  const code = String(err?.code || '')
  return code.includes('permission-denied') || /missing or insufficient permissions/i.test(err?.message || '')
}

const fs = () =>
  Promise.all([import('../lib/firebaseDb'), import('firebase/firestore')]).then(([{ db }, f]) => ({
    db,
    ...f,
  }))

/** Best average among ≥ 3 members: Top 3 / Platz 2 / Platz 1 → feature-use keys for the badges. */
export function clubRankFeatures(club, uid, minMembers = 3) {
  const ranked = (club || []).filter((m) => m.avg != null && Number(m.rounds) > 0)
  if (ranked.length < minMembers) return []
  const me = ranked.find((m) => m.uid === uid)
  if (!me) return []
  const rank = ranked.filter((m) => m.avg < me.avg).length + 1 // shared ranks
  const out = []
  if (rank <= 3) out.push('club_top3')
  if (rank <= 2) out.push('club_top2')
  if (rank <= 1) out.push('club_first')
  return out
}
function trackClubRank(club, uid) {
  clubRankFeatures(club, uid).forEach((k) => trackFeature(k))
}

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
    fromCache: false, // list shown from the local cache while offline
    loading: false,
    error: '',
    profile: { clubOptIn: false, clubDisplayName: '', firstname: '', lastname: '' },
    club: [], // publicStats docs: { uid, displayName, rounds, avg, best, holeAvg, aces, updatedAt }
    clubLoaded: false,
    clubError: '',
    clubFromCache: false, // club list shown from the local cache (offline)
    clubLocked: false, // publicStats not readable yet (rules for it not deployed)
    noHoleCounts: false, // live rules do not know holeN/holeAces yet (Bahn-Infos)
    clubPending: false, // preference saved, but publicStats write was denied
    lateSaveError: '', // a queued (offline) round was rejected by the server later
    lastSave: null, // result of diffAfterSave() for the unlock overlay
  }),
  getters: {
    stats: (s) => computeStats(s.games),
    badges() {
      const b = useBadgesStore()
      return badgeStates(this.games, b.ctx, { seen: b.seen })
    },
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
      if (!uid || (this.loaded && !force && !(this.fromCache && isOnline())) || this.loading) return
      this.loading = true
      this.error = ''
      try {
        const { db, collection, doc } = await fs()
        // Offline (or no answer from the server): fall back to the local cache.
        const [snap, userSnap] = await Promise.all([
          readDocs(collection(db, 'playedGames', uid, uid)),
          readDoc(doc(db, 'users', uid)).catch(() => null),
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
        // Data that came only from the local cache is shown, but fetched again once online.
        this.fromCache = Boolean(snap.metadata?.fromCache)
        if (this.fromCache && !isOnline() && snap.empty) {
          // Nothing cached on this device yet: don't claim "no rounds saved".
          throw Object.assign(new Error('offline-empty'), { code: 'offline-empty' })
        }
        this.loaded = true
        // Feature-use map + badge meta live in the same user doc (no extra read).
        try {
          const badges = useBadgesStore()
          badges.setUser(uid)
          await badges.hydrate(uid, u)
          if (this.profile.clubOptIn) trackFeature('club_optin')
          badges.checkProfile({ ...this.profile })
          await badges.evaluate()
        } catch {
          /* badges are a bonus: never break loading the statistics */
        }
      } catch (err) {
        if (!(await useAuthStore().handleSessionError(err)))
          this.error = isOnline()
            ? 'Resultate konnten nicht geladen werden.'
            : 'Offline – deine gespeicherten Resultate sind auf diesem Gerät noch nicht verfügbar.'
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
      const badges = useBadgesStore()
      badges.ensureBaseline(this.games) // before the new round changes anything
      const { db, doc, setDoc, collection, serverTimestamp } = await fs()
      try {
        // playedGames/{uid}/{uid}/{autoId}. The id is generated locally, so the round is usable
        // at once; the returned promise settles only when the server has confirmed the write.
        const ref = doc(collection(db, 'playedGames', uid, uid))
        const write = setDoc(ref, {
          playedGame,
          caclHits,
          userId: uid,
          createdAt: serverTimestamp(),
        })
        // Offline: do not wait (it is queued in the persistent cache and syncs by itself).
        // Online: wait briefly so rule errors (permission denied, …) are shown to the user;
        // on a very slow connection the write simply continues in the background.
        let queued = !isOnline()
        if (!queued) queued = timedOut(await settleWithin(write, 8000))
        if (queued) this._trackPending(ref.id, write)
        const game = normalizeGame(ref.id, { playedGame, caclHits, createdAt: new Date() })
        const diff = diffAfterSave(this.games, game, badges.ctx)
        this.games = [...this.games, game]
        this.lastSave = diff
        badges.markAnnounced(diff.newBadges) // shown in the unlock sheet right now
        if (diff.newBest) track('personal_best')
        if (this.profile.clubOptIn) this.syncPublic().catch(() => {})
        return { ...diff, queued }
      } catch (err) {
        await useAuthStore().handleSessionError(err)
        throw err
      }
    },
    /** Counts a write that is still waiting for the server; rolls the round back if it is rejected. */
    _trackPending(id, write) {
      pendingSync.value++
      write
        .catch((err) => {
          this.games = this.games.filter((g) => g.id !== id)
          this.lateSaveError =
            'Eine offline gespielte Runde konnte nicht synchronisiert werden: ' +
            (isPermissionDenied(err) ? 'Zugriff verweigert (bitte neu einloggen).' : err?.message || 'unbekannter Fehler')
        })
        .finally(() => {
          pendingSync.value = Math.max(0, pendingSync.value - 1)
        })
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
        if (enabled) {
          trackFeature('club_optin')
          useBadgesStore().checkProfile({ ...this.profile })
        }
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
      if (this.clubLoaded && !force && !(this.clubFromCache && isOnline())) return
      this.clubError = ''
      try {
        const { db, collection } = await fs()
        // Online: server (cached copy if it does not answer). Offline: local cache at once.
        const snap = await readDocs(collection(db, 'publicStats'))
        if (snap.metadata?.fromCache && snap.empty && !isOnline() && !this.clubLoaded) {
          return // nothing cached on this device yet: the view shows the offline hint
        }
        this.clubFromCache = Boolean(snap.metadata?.fromCache)
        this.club = snap.docs
          .map((d) => ({ uid: d.id, ...d.data() }))
          .filter((x) => x.displayName && Number(x.rounds) > 0)
        this.clubLoaded = true
        this.clubLocked = false
        trackClubRank(this.club, this.uid)
        // Member opted in but their public doc is missing (e.g. opted in before the rules
        // shipped): publish it now.
        const mine = this.club.find((x) => x.uid === this.uid)
        // ... or it predates the per-hole counters (Bahn-Infos): refresh it once.
        if (
          isOnline() &&
          !this.clubFromCache &&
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
