// Club membership: self-declaration + confirmation by other members.
//
// users/{uid}.isClubMember          the person's OWN claim ("ich bin Klubmitglied") – writable by the owner, so it is
//                                   only a claim, never proof.
// memberClaims/{uid}                { status: 'pending' | 'confirmed' | 'rejected', displayName, createdAt,
//                                     confirmedBy, confirmedByName, confirmedAt | rejectedBy, rejectedByName, rejectedAt }
//                                   Written by the owner ONLY as 'pending'; only an admin or an already confirmed member
//                                   (never the person themselves) can set 'confirmed' / 'rejected' (firestore.rules).
//
// Effective status (membershipState):
//   isClubMember false                         -> 'none'
//   isClubMember true, NO claim document       -> 'confirmed'  (grandfathered: everybody who was a member before this
//                                                  feature has no claim document => no data migration needed)
//   isClubMember true, claim.status            -> that status ('pending' shown as "Mitglied (unbestätigt)")
// The rules guarantee that nobody can flip isClubMember to true WITHOUT creating a pending claim in the same batch,
// so "no claim" can only mean "member from before" (or set by an admin).
//
// While the new rules are not deployed, memberClaims is unreadable: the app then behaves exactly like before
// (claimsAvailable = false, everybody who declared counts as member, no confirmation UI).
//
// No Firebase imports at the top: the pure helpers are unit-tested (tests/memberClaims.test.js).

/** Number of confirmations needed. 1 today (one confirmed member or an admin); kept as a constant so it can be raised. */
export const CONFIRMATIONS_NEEDED = 1

export const CLAIM_STATUS = { pending: 'pending', confirmed: 'confirmed', rejected: 'rejected' }

export const STATE_LABELS = {
  none: 'Kein Klubmitglied',
  confirmed: 'Klubmitglied',
  pending: 'Mitglied (unbestätigt)',
  rejected: 'Mitgliedschaft abgelehnt',
}

/** Effective membership state from the own declaration and the claim document (or null). */
export function membershipState(declared, claim) {
  if (!declared) return 'none'
  if (!claim) return 'confirmed'
  return claim.status === CLAIM_STATUS.pending || claim.status === CLAIM_STATUS.rejected ? claim.status : 'confirmed'
}

/** Member-only privileges (whatever the app grants club members) apply once confirmed. Admins always count. */
export const isConfirmedMember = (state, role) => state === 'confirmed' || role === 'admin'

/** Who may confirm / reject open claims: admins and confirmed club members (never for themselves). */
export const canDecideClaims = (state, role) => role === 'admin' || state === 'confirmed'

/** Clean, length-limited display name of a claim (users/{uid} stays private, the claim carries the name). */
export function claimName(profile) {
  return ([profile?.firstname, profile?.lastname].filter(Boolean).join(' ').trim() || 'Ohne Namen').slice(0, 60)
}

/** Why a decision is not possible (German text) or '' when it is. */
export function decisionError({ claim, uid, byUid, canDecide }) {
  if (!byUid) return 'Nicht eingeloggt.'
  if (uid === byUid) return 'Du kannst dich nicht selbst bestätigen.'
  if (!canDecide) return 'Nur bestätigte Klubmitglieder und Admins können Mitgliedschaften bestätigen.'
  if (claim && claim.status !== CLAIM_STATUS.pending) return 'Diese Anfrage wurde schon entschieden.'
  return ''
}

/** Normalises a claim document (timestamps -> ms). */
export function readClaim(id, data) {
  const ms = (v) => (v && typeof v.toMillis === 'function' ? v.toMillis() : typeof v === 'number' ? v : null)
  return {
    uid: id,
    status: data.status,
    displayName: typeof data.displayName === 'string' ? data.displayName : 'Ohne Namen',
    createdAt: ms(data.createdAt),
    confirmedBy: data.confirmedBy || '',
    confirmedByName: data.confirmedByName || '',
    confirmedAt: ms(data.confirmedAt),
    rejectedBy: data.rejectedBy || '',
    rejectedByName: data.rejectedByName || '',
    rejectedAt: ms(data.rejectedAt),
  }
}

/** Firestore permission errors (rules not deployed / not allowed). */
export const isDenied = (e) => e?.code === 'permission-denied' || /permission|insufficient/i.test(String(e?.message || ''))

// ------------------------------------------------------------- Firestore

async function fs() {
  const [{ db }, f] = await Promise.all([import('./firebaseDb'), import('firebase/firestore')])
  return { db, ...f }
}

/**
 * Own claim document. Returns { available: true, claim|null } or { available: false } while the rules are old
 * (permission denied) – the caller then treats every declaration as confirmed, like before.
 */
export async function fetchOwnClaim(uid) {
  if (!uid) return { available: true, claim: null }
  const { db, doc } = await fs()
  const { readDoc } = await import('./offline')
  try {
    const snap = await readDoc(doc(db, 'memberClaims', uid))
    return { available: true, claim: snap.exists() ? readClaim(uid, snap.data()) : null }
  } catch (e) {
    if (isDenied(e)) return { available: false, claim: null }
    throw e
  }
}

/**
 * Declares membership: users/{uid}.isClubMember = true plus a PENDING claim, in ONE batch (the rules check both
 * together). While the old rules are live the claim part is denied: then only the flag is written (old behaviour).
 * Returns 'pending' (claim created) or 'legacy' (only the flag, no confirmation possible yet).
 */
export async function declareMembership(uid, profile, { merge = true } = {}) {
  const { db, doc, writeBatch, serverTimestamp } = await fs()
  const userRef = doc(db, 'users', uid)
  const claimRef = doc(db, 'memberClaims', uid)
  const batch = writeBatch(db)
  batch.set(userRef, { ...pickProfile(profile), isClubMember: true }, { merge })
  batch.set(claimRef, { status: 'pending', displayName: claimName(profile), createdAt: serverTimestamp() })
  try {
    await batch.commit()
    return 'pending'
  } catch (e) {
    if (!isDenied(e)) throw e
  }
  // old rules: memberClaims is not allowed, the plain profile write was fine
  const { setDoc } = await fs()
  await setDoc(userRef, { ...pickProfile(profile), isClubMember: true }, { merge })
  return 'legacy'
}

function pickProfile(p) {
  const out = {}
  for (const k of ['firstname', 'lastname', 'email']) if (typeof p?.[k] === 'string') out[k] = p[k]
  return out
}

/** Takes the declaration back (flag false + claim deleted in one batch; the claim delete may be unknown to old rules). */
export async function withdrawMembership(uid) {
  const { db, doc, writeBatch, updateDoc } = await fs()
  const userRef = doc(db, 'users', uid)
  const batch = writeBatch(db)
  batch.update(userRef, { isClubMember: false })
  batch.delete(doc(db, 'memberClaims', uid))
  try {
    await batch.commit()
  } catch (e) {
    if (!isDenied(e)) throw e
    await updateDoc(userRef, { isClubMember: false })
  }
}

/** Re-submits a rejected claim (the owner may only write 'pending'). */
export async function resubmitClaim(uid, profile) {
  const { db, doc, setDoc, serverTimestamp } = await fs()
  await setDoc(doc(db, 'memberClaims', uid), { status: 'pending', displayName: claimName(profile), createdAt: serverTimestamp() })
}

/** Open claims for confirmers (admins / confirmed members). Throws when the rules deny it. */
export async function listOpenClaims() {
  const { db, collection, query, where, getDocs } = await fs()
  const snap = await getDocs(query(collection(db, 'memberClaims'), where('status', '==', 'pending')))
  return snap.docs.map((d) => readClaim(d.id, d.data())).sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0))
}

/** Reads one claim (admin view). null when none / not readable. */
export async function fetchClaim(uid) {
  const { db, doc, getDoc } = await fs()
  try {
    const snap = await getDoc(doc(db, 'memberClaims', uid))
    return snap.exists() ? readClaim(uid, snap.data()) : null
  } catch (e) {
    if (isDenied(e)) return null
    throw e
  }
}

/** Confirms or rejects (decision 'confirmed' | 'rejected'); who + when are stored (uid, name and server time). */
export async function decideClaim(uid, decision, by) {
  const { assertOnline } = await import('./offline')
  assertOnline()
  if (decision !== 'confirmed' && decision !== 'rejected') throw new Error('Ungültige Entscheidung.')
  const err = decisionError({ uid, byUid: by?.uid, canDecide: true })
  if (err) throw new Error(err)
  const { db, doc, updateDoc, serverTimestamp } = await fs()
  const name = String(by.name || '').slice(0, 60)
  const patch =
    decision === 'confirmed'
      ? { status: 'confirmed', confirmedBy: by.uid, confirmedByName: name, confirmedAt: serverTimestamp() }
      : { status: 'rejected', rejectedBy: by.uid, rejectedByName: name, rejectedAt: serverTimestamp() }
  await updateDoc(doc(db, 'memberClaims', uid), patch)
}
