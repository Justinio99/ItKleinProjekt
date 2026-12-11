import { defineStore } from 'pinia'
import { useAuthStore } from './auth'
import { assertOnline } from '../lib/offline'
import { ADMIN_CHECK_FAILED_MESSAGE, LAST_ADMIN_MESSAGE, checkLastAdmin } from '../lib/lastAdmin'

// Account management (Firebase Auth modular SDK + Firestore), all lazily loaded.
async function loadAuthSdk() {
  const [{ auth }, fa] = await Promise.all([import('../lib/firebaseAuth'), import('firebase/auth')])
  return { auth, ...fa }
}
async function loadDb() {
  const [{ db }, fs] = await Promise.all([import('../lib/firebaseDb'), import('firebase/firestore')])
  return { db, ...fs }
}

function requireUser(auth) {
  assertOnline() // every account action needs the server
  if (!auth.currentUser) throw Object.assign(new Error('Nicht eingeloggt'), { code: 'auth/no-user' })
  return auth.currentUser
}

export const useAccountStore = defineStore('account', {
  actions: {
    /** Profile document users/{uid} (firstname, lastname, isClubMember) – same layout as before. */
    async loadProfile(uid) {
      const { db, doc, getDoc } = await loadDb()
      const snap = await getDoc(doc(db, 'users', uid))
      return snap.exists() ? snap.data() : null
    },

    /** Updates the display name in Auth and firstname/lastname in users/{uid} (merge). */
    async updateName({ firstname, lastname }) {
      const { auth, updateProfile } = await loadAuthSdk()
      const user = requireUser(auth)
      const displayName = [firstname, lastname].filter(Boolean).join(' ').trim()
      await updateProfile(user, { displayName })
      const { db, doc, setDoc } = await loadDb()
      await setDoc(doc(db, 'users', user.uid), { firstname, lastname }, { merge: true })
    },

    async reauthenticate(password) {
      const { auth, EmailAuthProvider, reauthenticateWithCredential } = await loadAuthSdk()
      const user = requireUser(auth)
      const cred = EmailAuthProvider.credential(user.email, password)
      await reauthenticateWithCredential(user, cred)
    },

    /**
     * Sends a verification link to the NEW address; the change takes effect after the user
     * clicks it. Re-authenticates first when a password is given.
     */
    async changeEmail(newEmail, password) {
      const sdk = await loadAuthSdk()
      const user = requireUser(sdk.auth)
      sdk.auth.languageCode = 'de'
      if (password) await this.reauthenticate(password)
      await sdk.verifyBeforeUpdateEmail(user, newEmail)
    },

    async changePassword(currentPassword, newPassword) {
      const sdk = await loadAuthSdk()
      const user = requireUser(sdk.auth)
      await this.reauthenticate(currentPassword)
      await sdk.updatePassword(user, newPassword)
    },

    async sendVerification() {
      const { auth, sendEmailVerification } = await loadAuthSdk()
      const user = requireUser(auth)
      auth.languageCode = 'de'
      await sendEmailVerification(user)
    },

    /** Reloads the Firebase user (e.g. after clicking a verification link) and returns fresh info. */
    async reloadUser() {
      const { auth } = await loadAuthSdk()
      if (!auth.currentUser) return null
      await auth.currentUser.reload()
      return auth.currentUser
    },

    /**
     * Deletes all Firestore data of the user (users/{uid} and playedGames/{uid}/{uid}/*),
     * then the Auth account. Re-authenticates first when a password is given.
     * Returns the number of deleted game documents.
     */
    async deleteAccount(password) {
      const sdk = await loadAuthSdk()
      const user = requireUser(sdk.auth)
      if (password) await this.reauthenticate(password)
      const uid = user.uid

      // Last-admin protection: before ANY data is removed, make sure another admin remains.
      let last
      try {
        last = await checkLastAdmin(uid)
      } catch (err) {
        throw Object.assign(new Error(ADMIN_CHECK_FAILED_MESSAGE), { code: 'app/admin-check-failed', cause: err })
      }
      if (last) throw Object.assign(new Error(LAST_ADMIN_MESSAGE), { code: 'app/last-admin' })

      const { db, doc, deleteDoc, collection, getDocs, writeBatch } = await loadDb()
      const games = await getDocs(collection(db, 'playedGames', uid, uid))
      let deleted = 0
      let batch = writeBatch(db)
      let n = 0
      for (const d of games.docs) {
        batch.delete(d.ref)
        n++
        deleted++
        if (n === 450) {
          await batch.commit()
          batch = writeBatch(db)
          n = 0
        }
      }
      if (n > 0) await batch.commit()
      await deleteDoc(doc(db, 'playedGames', uid))
      await deleteDoc(doc(db, 'users', uid))
      // Club membership claim (memberClaims, not deployed with the old rules): remove it with the profile.
      await deleteDoc(doc(db, 'memberClaims', uid)).catch(() => {})
      // Opt-in club leaderboard entry (feature/stats-badges); ignore if rules don't allow it yet.
      await deleteDoc(doc(db, 'publicStats', uid)).catch(() => {})

      useAuthStore().markExplicitSignOut()
      await sdk.deleteUser(user)
      return deleted
    },
  },
})
