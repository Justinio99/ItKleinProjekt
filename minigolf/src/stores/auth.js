import { defineStore } from 'pinia'
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
} from 'firebase/auth'
import { doc, setDoc } from 'firebase/firestore'
import { auth, db } from '../lib/firebase'

let readyPromise = null

const ERRORS = {
  'auth/invalid-email': 'Ungültige E-Mail-Adresse.',
  'auth/user-disabled': 'Dieses Konto wurde deaktiviert.',
  'auth/user-not-found': 'E-Mail oder Passwort ist falsch.',
  'auth/wrong-password': 'E-Mail oder Passwort ist falsch.',
  'auth/invalid-credential': 'E-Mail oder Passwort ist falsch.',
  'auth/email-already-in-use': 'Diese E-Mail-Adresse wird bereits verwendet.',
  'auth/weak-password': 'Das Passwort muss mindestens 6 Zeichen lang sein.',
  'auth/too-many-requests': 'Zu viele Versuche. Bitte später erneut versuchen.',
  'auth/network-request-failed': 'Keine Verbindung. Bitte Internetverbindung prüfen.',
}

export function authErrorMessage(err) {
  return ERRORS[err?.code] || err?.message || 'Unbekannter Fehler.'
}

export const useAuthStore = defineStore('auth', {
  state: () => ({
    user: null, // { uid, email }
    initialized: false,
  }),
  getters: {
    isLoggedIn: (s) => Boolean(s.user),
  },
  actions: {
    init() {
      if (readyPromise) return readyPromise
      readyPromise = new Promise((resolve) => {
        onAuthStateChanged(auth, (user) => {
          this.user = user ? { uid: user.uid, email: user.email } : null
          this.initialized = true
          resolve(user)
        })
      })
      return readyPromise
    },
    ready() {
      return this.init()
    },
    async login(email, password) {
      await signInWithEmailAndPassword(auth, email, password)
    },
    async signup({ email, password, firstname, lastname, isClubMember }) {
      const cred = await createUserWithEmailAndPassword(auth, email, password)
      // Same document layout as the original app: users/{uid}
      await setDoc(doc(db, 'users', cred.user.uid), {
        firstname,
        lastname,
        isClubMember,
      })
    },
    async logout() {
      await signOut(auth)
    },
  },
})
