// Firebase modular SDK (v10+). Same project/config as the original Vue 2 app.
// The app is initialised here; Auth and Firestore live in separate modules so they
// are loaded lazily (dynamic import) and kept out of the main bundle.
import { initializeApp } from 'firebase/app'
import { firebaseConfig } from './firebaseConfig'

export { firebaseConfig }

export const firebaseApp = initializeApp(firebaseConfig)
