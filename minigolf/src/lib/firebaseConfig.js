// Public Firebase web config (no secrets). Kept free of SDK imports so it can be used from the main bundle.
export const firebaseConfig = {
  apiKey: 'AIzaSyAFp5CCNfNwObPjYf3FdbtBwUoGl245OJg',
  authDomain: 'minigolf-club-bern.firebaseapp.com',
  databaseURL: 'https://minigolf-club-bern.firebaseio.com',
  projectId: 'minigolf-club-bern',
  storageBucket: 'minigolf-club-bern-holes',
  messagingSenderId: '39177503999',
  // Web app "Minigolf Bern-Waldau" (Firebase console). No Analytics: usage is counted anonymously
  // in Firestore (src/lib/usage.js).
  appId: '1:39177503999:web:555f7d6892e07492a3f8ca',
}
