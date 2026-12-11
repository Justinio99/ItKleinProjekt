import { defineStore } from 'pinia'
import { useRoleStore } from './role'
import {
  canDecideClaims, claimName, declareMembership, decideClaim, fetchOwnClaim, isConfirmedMember, listOpenClaims,
  membershipState, resubmitClaim, withdrawMembership,
} from '../lib/memberClaims'

let loadedFor = undefined

/**
 * Own club membership (users/{uid}.isClubMember + memberClaims/{uid}) and the open claims a confirmer sees.
 * While the new rules are not deployed (claimsAvailable = false) it behaves like before: a declaration counts at once,
 * and the confirmation UI stays hidden.
 */
export const useMembershipStore = defineStore('membership', {
  state: () => ({
    uid: null,
    profile: null, // own users/{uid} data (firstname, lastname, email, isClubMember)
    claim: null, // own memberClaims/{uid} or null
    claimsAvailable: false, // false while the rules do not know memberClaims (permission denied)
    loaded: false,
    open: [], // pending claims of OTHER people (only filled for admins / confirmed members)
    openLoaded: false,
    error: '',
  }),
  getters: {
    declared: (s) => Boolean(s.profile?.isClubMember),
    state(s) {
      if (!s.profile?.isClubMember) return 'none'
      return s.claimsAvailable ? membershipState(true, s.claim) : 'confirmed'
    },
    role: () => useRoleStore().role,
    confirmedMember() {
      return isConfirmedMember(this.state, this.role)
    },
    canDecide() {
      return this.claimsAvailable && canDecideClaims(this.state, this.role)
    },
    openCount: (s) => s.open.length,
  },
  actions: {
    async load(user, { force = false } = {}) {
      const uid = user && !user.isAnonymous ? user.uid : null
      if (!uid) {
        this.$reset()
        loadedFor = null
        return
      }
      if (!force && loadedFor === uid) return
      loadedFor = uid
      this.uid = uid
      try {
        const [{ db }, { doc }, { readDoc }] = await Promise.all([import('../lib/firebaseDb'), import('firebase/firestore'), import('../lib/offline')])
        const [snap, own] = await Promise.all([readDoc(doc(db, 'users', uid)), fetchOwnClaim(uid)])
        if (loadedFor !== uid) return
        this.profile = snap.exists() ? snap.data() : null
        this.claim = own.claim
        this.claimsAvailable = own.available
        this.loaded = true
        this.error = ''
      } catch (e) {
        if (loadedFor === uid) {
          loadedFor = undefined // retry next time
          this.error = e?.message || 'Mitgliedschaft konnte nicht geladen werden.'
        }
        return
      }
      await this.refreshOpen()
    },
    /** Open claims of others (admins / confirmed members). Quietly empty when not allowed. */
    async refreshOpen() {
      if (!this.canDecide) {
        this.open = []
        this.openLoaded = true
        return
      }
      try {
        this.open = (await listOpenClaims()).filter((c) => c.uid !== this.uid)
      } catch {
        this.open = []
      }
      this.openLoaded = true
    },
    /** Declares membership (pending claim). Returns 'pending' | 'legacy'. */
    async declare() {
      const how = await declareMembership(this.uid, this.profile || {})
      await this.load({ uid: this.uid }, { force: true })
      return how
    },
    async withdraw() {
      await withdrawMembership(this.uid)
      await this.load({ uid: this.uid }, { force: true })
    },
    async resubmit() {
      await resubmitClaim(this.uid, this.profile || {})
      await this.load({ uid: this.uid }, { force: true })
    },
    /** Confirm / reject an open claim of somebody else. */
    async decide(uid, decision) {
      await decideClaim(uid, decision, { uid: this.uid, name: claimName(this.profile) })
      this.open = this.open.filter((c) => c.uid !== uid)
    },
  },
})
