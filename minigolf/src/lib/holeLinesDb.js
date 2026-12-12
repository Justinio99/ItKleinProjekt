// Line (tee / banks / portal choice / hole) of a hole diagram saved FOR EVERYBODY by an admin:
// Firestore holeLines/{n} = { number, line: <lineToDoc>, updatedAt, updatedBy (uid only) }.
// Public read, admin-only write (firestore.rules). Load order in the app:
// local draft (this device) > holeLines/{n} > bundled src/data/holeScenes/{n}.json.
import { assertOnline, readDoc } from './offline'

const fs = () =>
  Promise.all([import('./firebaseDb'), import('firebase/firestore')]).then(([{ db }, f]) => ({ db, ...f }))

/**
 * The shared doc of hole n: { line, variants, updatedAt }; `line` = default line (also the only thing old docs have),
 * `variants` = [{ id, name, line }] (default first) or null. null when nothing is saved / offline / rules not live yet.
 */
export async function fetchSharedDoc(n) {
  try {
    const { db, doc } = await fs()
    const snap = await readDoc(doc(db, 'holeLines', String(n)), 4000)
    if (!snap || !snap.exists?.()) return null
    const data = snap.data()
    if (!data || !data.line) return null
    return {
      line: { ...data.line, updatedAt: data.updatedAt || null },
      variants: Array.isArray(data.variants) && data.variants.length ? data.variants : null,
      updatedAt: data.updatedAt || null,
    }
  } catch {
    return null
  }
}
/** The shared default line doc of hole n, or null (kept for callers that do not know variants). */
export async function fetchSharedLine(n) {
  const d = await fetchSharedDoc(n)
  return d ? d.line : null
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

/**
 * Admin only: saves up to 4 named variants for everybody. `variantDocs` = variantsToDocs(...), default first, validated with
 * variantsError(). holeLines/{n}.line mirrors the default variant (old builds / old rules keep working). Needs the variants
 * rules (feature/line-variants) – with older rules Firestore answers permission-denied.
 */
export async function saveSharedVariants(n, variantDocs, uid) {
  assertOnline()
  if (!uid) throw new Error('Nicht eingeloggt.')
  const { db, doc, setDoc, serverTimestamp } = await fs()
  const clean = variantDocs.map((v) => {
    const line = { ...v.line, example: false }
    delete line.note
    delete line.updatedAt
    return { id: v.id, name: v.name, line }
  })
  await setDoc(doc(db, 'holeLines', String(n)), { number: Number(n), line: clean[0].line, variants: clean, updatedAt: serverTimestamp(), updatedBy: uid })
}

/** Admin only: removes the shared line -> everybody sees the bundled default again. */
export async function deleteSharedLine(n) {
  assertOnline()
  const { db, doc, deleteDoc } = await fs()
  await deleteDoc(doc(db, 'holeLines', String(n)))
}
