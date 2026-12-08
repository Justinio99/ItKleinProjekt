import { getFirestore, initializeFirestore, persistentLocalCache, persistentMultipleTabManager } from 'firebase/firestore'
import { firebaseApp } from './firebaseApp'

// Persistent local cache: shared (live) games survive a reload while offline and queued writes
// are kept until the connection is back. Falls back to the default in-memory cache.
function createDb() {
  try {
    return initializeFirestore(firebaseApp, {
      localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
    })
  } catch {
    return getFirestore(firebaseApp)
  }
}

export const db = createDb()
