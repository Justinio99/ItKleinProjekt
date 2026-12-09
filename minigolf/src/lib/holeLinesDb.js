// Line (tee / banks / portal choice / hole) of a hole diagram saved FOR EVERYBODY by an admin:
// Firestore holeLines/{n} = { number, line: <lineToDoc>, updatedAt, updatedBy (uid only) }.
// Public read, admin-only write (firestore.rules). Load order in the app:
// local draft (this device) > holeLines/{n} > bundled src/data/holeScenes/{n}.json.
import { assertOnline, readDoc } from './offline'

const fs = () =>
  Promise.all([import('./firebaseDb'), import('firebase/firestore')]).then(([{ db }, f]) => ({ db, ...f }))

/** The shared line doc of hole n, or null (none saved, offline, or rules not live yet). */
export async function fetchSharedLine(n) {
  try {
    const { db, doc } = await fs()
    const snap = await readDoc(doc(db, 'holeLines', String(n)), 4000)
    if (!snap || !snap.exists?.()) return null
    const data = snap.data()
    return data && data.line ? { ...data.line, updatedAt: data.updatedAt || null } : null
  } catch {
    return null
  }
}

/** Admin only (enforced by the rules). `lineDoc` = lineToDoc(line), validated with sharedLineError(). */
export async function saveSharedLine(n, lineDoc, uid) {
  assertOnline()
  if (!uid) throw new Error('Nicht eingeloggt.')
  const { db, doc, setDoc, serverTimestamp } = await fs()
  const line = { ...lineDoc, example: false }
  delete line.note
  delete line.updatedAt
  await setDoc(doc(db, 'holeLines', String(n)), { number: Number(n), line, updatedAt: serverTimestamp(), updatedBy: uid })
}

/** Admin only: removes the shared line -> everybody sees the bundled default again. */
export async function deleteSharedLine(n) {
  assertOnline()
  const { db, doc, deleteDoc } = await fs()
  await deleteDoc(doc(db, 'holeLines', String(n)))
}
