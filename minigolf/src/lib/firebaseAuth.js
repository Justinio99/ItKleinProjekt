import {
  initializeAuth,
  browserLocalPersistence,
  indexedDBLocalPersistence,
  connectAuthEmulator,
} from 'firebase/auth'
import { firebaseApp } from './firebaseApp'

// Sessions persist across reloads/tabs (localStorage). Sessions that were stored by the
// previous version in IndexedDB are picked up and migrated automatically by the SDK.
export const auth = initializeAuth(firebaseApp, {
  persistence: [browserLocalPersistence, indexedDBLocalPersistence],
})

if (import.meta.env.DEV && import.meta.env.VITE_USE_EMULATORS === '1') {
  connectAuthEmulator(auth, `http://127.0.0.1:${Number(import.meta.env.VITE_AUTH_EMULATOR_PORT) || 9099}`, { disableWarnings: true })
}
