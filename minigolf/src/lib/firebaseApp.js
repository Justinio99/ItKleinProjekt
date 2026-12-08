// Firebase modular SDK (v10+). Same project/config as the original Vue 2 app.
// The app is initialised here; Auth and Firestore live in separate modules so they
// are loaded lazily (dynamic import) and kept out of the main bundle.
import { initializeApp } from 'firebase/app'

export const firebaseConfig = {
  apiKey: 'AIzaSyAFp5CCNfNwObPjYf3FdbtBwUoGl245OJg',
  authDomain: 'minigolf-club-bern.firebaseapp.com',
  databaseURL: 'https://minigolf-club-bern.firebaseio.com',
  projectId: 'minigolf-club-bern',
  storageBucket: 'minigolf-club-bern.appspot.com',
  messagingSenderId: '39177503999',
}

export const firebaseApp = initializeApp(firebaseConfig)
