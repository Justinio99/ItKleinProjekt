import { defineStore } from 'pinia'
// Firebase Auth / Firestore are loaded lazily (dynamic import) to keep the main bundle small.
const loadAuth = async () => {
  const [{ auth }, fa] = await Promise.all([import('../lib/firebaseAuth'), import('firebase/auth')])
  return { auth, ...fa }
}

let readyPromise = null

export function snapshotUser(user) {
  return {
    uid: user.uid,
    email: user.email,
    displayName: user.displayName || '',
    emailVerified: Boolean(user.emailVerified),
    createdAt: user.metadata?.creationTime || null,
  }
}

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
              this.user = user && !user.isAnonymous ? snapshotUser(user) : null
              this.revision = (this.revision || 0) + 1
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
      // Verification e-mail (German). Failure must not break the signup itself.
      try {
        const { sendEmailVerification } = await import('firebase/auth')
        auth.languageCode = 'de'
        await sendEmailVerification(cred.user)
      } catch {
        /* user can resend from "Mein Konto" */
      }
    },
    /** Re-reads the Firebase user and updates the store snapshot. */
    setUserSnapshot(user) {
      this.user = user && !user.isAnonymous ? snapshotUser(user) : null
      this.revision = (this.revision || 0) + 1
    },
    /**
     * Sends a password reset e-mail (German template). Resolves neutrally when the account does
     * not exist, so the UI never reveals whether an e-mail is registered.
     */
    async sendPasswordReset(email) {
      const { auth, sendPasswordResetEmail } = await loadAuth()
      auth.languageCode = 'de'
      try {
        await sendPasswordResetEmail(auth, email)
      } catch (err) {
        if (err?.code === 'auth/user-not-found') return
        throw err
      }
    },
    async logout() {
      const { auth, signOut } = await loadAuth()
      await signOut(auth)
    },
  },
})
