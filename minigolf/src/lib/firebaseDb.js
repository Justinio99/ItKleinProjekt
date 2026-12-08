import { getFirestore, connectFirestoreEmulator } from 'firebase/firestore'
import { firebaseApp } from './firebaseApp'

export const db = getFirestore(firebaseApp)

if (import.meta.env.DEV && import.meta.env.VITE_USE_EMULATORS === '1') {
  connectFirestoreEmulator(db, '127.0.0.1', 8080)
}
