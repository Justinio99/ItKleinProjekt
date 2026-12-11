import { defineStore } from 'pinia'
import { AUTH_PROVIDERS } from '../lib/constants'
import { assertOnline } from '../lib/offline'
// Firebase Auth / Firestore are loaded lazily (dynamic import) to keep the main bundle small.
const loadAuth = async () => {
  const [{ auth }, fa] = await Promise.all([import('../lib/firebaseAuth'), import('firebase/auth')])
  return { auth, ...fa }
}

// Remembers (uid only, no PII) that this device had a session, so the UI can show a neutral
// loading state instead of flashing "Login" and can tell an expired session from a guest.
const HINT_KEY = 'mcbern.auth.hint'
const readHint = () => {
  try {
    return localStorage.getItem(HINT_KEY) || ''
  } catch {
    return ''
  }
}
const writeHint = (uid) => {
  try {
    if (uid) localStorage.setItem(HINT_KEY, uid)
    else localStorage.removeItem(HINT_KEY)
  } catch {
    /* ignore */
  }
}

let readyPromise = null
let explicitLogout = false
let lastVerify = 0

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
  'auth/user-disabled': 'Dieses Konto wurde gesperrt. Bitte melde dich beim Vorstand.',
  'auth/user-not-found': 'E-Mail oder Passwort ist falsch.',
  'auth/wrong-password': 'E-Mail oder Passwort ist falsch.',
  'auth/invalid-credential': 'E-Mail oder Passwort ist falsch.',
  'auth/email-already-in-use': 'Diese E-Mail-Adresse wird bereits verwendet.',
  'auth/weak-password': 'Das Passwort muss mindestens 6 Zeichen lang sein.',
  'auth/too-many-requests': 'Zu viele Versuche. Bitte später erneut versuchen.',
  'auth/network-request-failed': 'Keine Verbindung. Bitte Internetverbindung prüfen.',
  'auth/popup-closed-by-user': 'Anmeldung abgebrochen.',
  'auth/operation-not-allowed': 'Diese Anmeldeart ist noch nicht aktiviert.',
  'auth/account-exists-with-different-credential':
    'Für diese E-Mail gibt es schon ein Konto mit einer anderen Anmeldeart.',
}

// Errors that mean the stored session is no longer valid.
const SESSION_ERRORS = new Set([
  'auth/user-token-expired',
  'auth/user-disabled',
  'auth/user-not-found',
  'auth/invalid-user-token',
  'unauthenticated',
])

export function authErrorMessage(err) {
  return ERRORS[err?.code] || err?.message || 'Unbekannter Fehler.'
}

export const useAuthStore = defineStore('auth', {
  state: () => ({
    user: null, // see snapshotUser()
    initialized: false,
    revision: 0,
    // true while we expect a restored session (device had one) but Firebase isn't ready yet
    restoring: Boolean(readHint()),
    sessionExpired: false,
  }),
  getters: {
    // Anonymous users (shared live games) never end up in `user` (see init()), so they are guests.
    isLoggedIn: (s) => Boolean(s.user),
    providers: () => AUTH_PROVIDERS,
    hasExtraProviders: () => AUTH_PROVIDERS.google || AUTH_PROVIDERS.apple,
  },
  actions: {
    init() {
      if (readyPromise) return readyPromise
      readyPromise = new Promise((resolve) => {
        loadAuth()
          .then((fa) => {
            const { auth, onAuthStateChanged } = fa
            if (AUTH_PROVIDERS.google || AUTH_PROVIDERS.apple) {
              // finish a Google/Apple redirect sign-in (fallback when popups are blocked)
              fa.getRedirectResult(auth, fa.browserPopupRedirectResolver)
                .then((cred) => cred && this.ensureUserDoc(cred.user))
                .catch(() => {})
            }
            onAuthStateChanged(auth, (user) => {
              // Anonymous users (shared live games) are not "logged in" for the rest of the app.
              const real = user && !user.isAnonymous ? user : null
              const hadSession = Boolean(readHint())
              if (real) {
                this.user = snapshotUser(real)
                this.sessionExpired = false
                writeHint(real.uid)
              } else {
                // Device had a session, nobody pressed "Logout" -> the session expired / was revoked.
                if (hadSession && !explicitLogout) this.sessionExpired = true
                this.user = null
                writeHint('')
              }
              explicitLogout = false
              this.revision = (this.revision || 0) + 1
              this.initialized = true
              this.restoring = false
              resolve(user)
            })
          })
          .catch(() => {
            this.initialized = true
            this.restoring = false
            resolve(null)
          })
      })
      return readyPromise
    },
    ready() {
      return this.init()
    },
    /** Call with any Firebase error; signs out cleanly if the session is no longer valid. */
    async handleSessionError(err) {
      const code = err?.code || ''
      if (!SESSION_ERRORS.has(code) || !this.user) return false
      this.sessionExpired = true
      try {
        const { auth, signOut } = await loadAuth()
        await signOut(auth)
      } catch {
        /* ignore */
      }
      return true
    },
    /** Force-refreshes the ID token to detect revoked/expired sessions (e.g. on app resume). */
    async verifySession() {
      if (!this.user || Date.now() - lastVerify < 10 * 60 * 1000) return
      lastVerify = Date.now()
      try {
        const { auth } = await loadAuth()
        await auth.currentUser?.getIdToken(true)
      } catch (err) {
        await this.handleSessionError(err)
      }
    },
    /** Call before an intended sign-out that doesn't go through logout() (e.g. account deletion). */
    markExplicitSignOut() {
      explicitLogout = true
      this.sessionExpired = false
    },
    dismissSessionExpired() {
      this.sessionExpired = false
    },
    async login(email, password) {
      assertOnline()
      const { auth, signInWithEmailAndPassword } = await loadAuth()
      const cred = await signInWithEmailAndPassword(auth, email, password)
      this.sessionExpired = false
      this.syncProfileEmail(cred.user)
    },
    /** Google / Apple sign-in. Only reachable when the provider flag is on. */
    async loginWithProvider(name) {
      assertOnline()
      if (!AUTH_PROVIDERS[name]) throw new Error('Anmeldeart nicht aktiviert.')
      const fa = await loadAuth()
      const provider =
        name === 'google' ? new fa.GoogleAuthProvider() : new fa.OAuthProvider('apple.com')
      if (name === 'apple') provider.addScope('email')
      let cred
      try {
        cred = await fa.signInWithPopup(fa.auth, provider, fa.browserPopupRedirectResolver)
      } catch (err) {
        if (err?.code === 'auth/popup-blocked') {
          await fa.signInWithRedirect(fa.auth, provider, fa.browserPopupRedirectResolver)
          return
        }
        throw err
      }
      await this.ensureUserDoc(cred.user)
      this.sessionExpired = false
    },
    /** Keeps users/{uid}.email in sync (older profiles have none). Best effort, never throws. */
    async syncProfileEmail(user) {
      try {
        if (!user?.email) return
        const [{ db }, { doc, getDoc, updateDoc }] = await Promise.all([
          import('../lib/firebaseDb'),
          import('firebase/firestore'),
        ])
        const ref = doc(db, 'users', user.uid)
        const snap = await getDoc(ref)
        if (snap.exists() && snap.data().email !== user.email) await updateDoc(ref, { email: user.email })
      } catch {
        /* no profile document yet, or offline */
      }
    },
    async ensureUserDoc(user) {
      const [{ db }, { doc, getDoc, setDoc }] = await Promise.all([
        import('../lib/firebaseDb'),
        import('firebase/firestore'),
      ])
      const ref = doc(db, 'users', user.uid)
      const snap = await getDoc(ref)
      // featureUse/badgeMeta may already have created the doc (merge writes): check for the profile.
      if (snap.exists() && 'firstname' in snap.data()) return
      const [firstname = '', ...rest] = (user.displayName || '').split(' ')
      await setDoc(ref, { firstname, lastname: rest.join(' '), isClubMember: false, ...(user.email ? { email: user.email } : {}) }, { merge: true })
    },
    async signup({ email, password, firstname, lastname, isClubMember }) {
      assertOnline()
      const { auth, createUserWithEmailAndPassword } = await loadAuth()
      const cred = await createUserWithEmailAndPassword(auth, email, password)
      // Same document layout as the original app: users/{uid}
      const [{ db }, { doc, setDoc }] = await Promise.all([
        import('../lib/firebaseDb'),
        import('firebase/firestore'),
      ])
      // merge: the badge system may already have written featureUse (guest use merged on login).
      // "Club-Mitglied?" is only a claim: it creates a pending claim that other members have to confirm
      // (lib/memberClaims.js; falls back to the plain flag while the old rules are live).
      if (isClubMember) {
        const { declareMembership } = await import('../lib/memberClaims')
        await declareMembership(cred.user.uid, { firstname, lastname, email }) // email: shown to admins in "Mitglieder verwalten"
      } else {
        await setDoc(doc(db, 'users', cred.user.uid), { firstname, lastname, isClubMember: false, email }, { merge: true })
      }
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
      assertOnline()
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
      explicitLogout = true
      this.sessionExpired = false
      const { auth, signOut } = await loadAuth()
      await signOut(auth)
    },
  },
})
