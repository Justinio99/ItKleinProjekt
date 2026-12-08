import { defineStore } from 'pinia'
// Firebase Auth / Firestore are loaded lazily (dynamic import) to keep the main bundle small.
const loadAuth = async () => {
  const [{ auth }, fa] = await Promise.all([import('../lib/firebaseAuth'), import('firebase/auth')])
  return { auth, ...fa }
}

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
        loadAuth()
          .then(({ auth, onAuthStateChanged }) => {
            onAuthStateChanged(auth, (user) => {
              // Anonymous users (shared live games) are not "logged in" for the rest of the app.
              this.user = user && !user.isAnonymous ? { uid: user.uid, email: user.email } : null
              this.initialized = true
              resolve(user)
            })
          })
          .catch(() => {
            this.initialized = true
            resolve(null)
          })
      })
      return readyPromise
    },
    ready() {
      return this.init()
    },
    async login(email, password) {
      const { auth, signInWithEmailAndPassword } = await loadAuth()
      await signInWithEmailAndPassword(auth, email, password)
    },
    async signup({ email, password, firstname, lastname, isClubMember }) {
      const { auth, createUserWithEmailAndPassword } = await loadAuth()
      const cred = await createUserWithEmailAndPassword(auth, email, password)
      // Same document layout as the original app: users/{uid}
      const [{ db }, { doc, setDoc }] = await Promise.all([
        import('../lib/firebaseDb'),
        import('firebase/firestore'),
      ])
      await setDoc(doc(db, 'users', cred.user.uid), {
        firstname,
        lastname,
        isClubMember,
      })
    },
    async logout() {
      const { auth, signOut } = await loadAuth()
      await signOut(auth)
    },
  },
})
