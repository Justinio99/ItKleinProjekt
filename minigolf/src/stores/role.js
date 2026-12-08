import { defineStore } from 'pinia'
import { effectiveRole, fetchStoredRole, roleAllows } from '../lib/roles'

let loadedFor = undefined
let inflight = null

/** Central role state. Use the useRole() composable in components. */
export const useRoleStore = defineStore('role', {
  state: () => ({
    stored: null, // 'admin' | 'turnierleiter' | null (from roles/{uid})
    user: null, // mirror of the auth user (uid, isAnonymous)
    loading: false,
    error: '',
  }),
  getters: {
    role: (s) => effectiveRole(s.user, s.stored),
  },
  actions: {
    /** Loads (once per user) the role of the given auth user. */
    async load(user) {
      this.user = user ? { uid: user.uid, isAnonymous: Boolean(user.isAnonymous) } : null
      const uid = this.user && !this.user.isAnonymous ? this.user.uid : null
      if (!uid) {
        this.stored = null
        loadedFor = null
        return
      }
      if (loadedFor === uid) return inflight // may be null once loaded
      loadedFor = uid
      this.loading = true
      this.error = ''
      inflight = fetchStoredRole(uid)
        .then((r) => {
          if (loadedFor === uid) this.stored = r
        })
        .catch((e) => {
          // e.g. rules not deployed yet -> behave like a plain member
          if (loadedFor === uid) {
            this.stored = null
            loadedFor = undefined // try again on the next call (e.g. once back online)
            this.error = e?.message || 'Rolle konnte nicht geladen werden.'
          }
        })
        .finally(() => {
          this.loading = false
        })
      return inflight
    },
    setStored(role) {
      this.stored = role
    },
    can(action) {
      return roleAllows(this.role, action)
    },
  },
})
