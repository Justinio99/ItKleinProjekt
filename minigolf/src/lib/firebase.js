// Firebase modular SDK (v10+). Same project/config as the original Vue 2 app.
import { initializeApp } from 'firebase/app'
import { getAuth } from 'firebase/auth'
import { getFirestore } from 'firebase/firestore'

const firebaseConfig = {
  apiKey: 'AIzaSyAFp5CCNfNwObPjYf3FdbtBwUoGl245OJg',
  authDomain: 'minigolf-club-bern.firebaseapp.com',
  databaseURL: 'https://minigolf-club-bern.firebaseio.com',
  projectId: 'minigolf-club-bern',
  storageBucket: 'minigolf-club-bern.appspot.com',
  messagingSenderId: '39177503999',
}

export const firebaseApp = initializeApp(firebaseConfig)
export const auth = getAuth(firebaseApp)
export const db = getFirestore(firebaseApp)
