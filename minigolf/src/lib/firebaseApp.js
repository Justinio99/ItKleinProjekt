// Firebase modular SDK (v10+). Same project/config as the original Vue 2 app.
// The app is initialised here; Auth and Firestore live in separate modules so they
// are loaded lazily (dynamic import) and kept out of the main bundle.
import { initializeApp } from 'firebase/app'

export const firebaseConfig = {
  apiKey: 'AIzaSyAFp5CCNfNwObPjYf3FdbtBwUoGl245OJg',
  authDomain: 'minigolf-club-bern.firebaseapp.com',
  databaseURL: 'https://minigolf-club-bern.firebaseio.com',
  projectId: 'minigolf-club-bern',
  storageBucket: 'minigolf-club-bern.firebasestorage.app',
  messagingSenderId: '39177503999',
  // Web app "Minigolf Bern-Waldau" (Firebase console); measurementId = Google Analytics 4
  appId: '1:39177503999:web:555f7d6892e07492a3f8ca',
  measurementId: 'G-G5ZG05X5S1',
}

export const firebaseApp = initializeApp(firebaseConfig)
