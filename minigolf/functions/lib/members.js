// Member administration logic (pure functions of the Admin SDK instances, so they can be tested
// against the emulators without the Functions wrapper).
//
// What is stored where (see README in this folder):
//   auditLog/{autoId}  { action, targetUid, by, at, status, ... counters }   (NO names, NO e-mails)
//   locks/{uid}        { reason, lockedAt, lockedBy, authDisabled }           (same doc the app uses)

import { FieldValue } from 'firebase-admin/firestore'

export const REGION = 'europe-west6' // Zurich
export const DELETED_MARKER_NAME = 'Gelöschtes Mitglied'

/** Error with a Callable-compatible code. index.js turns it into an HttpsError. */
export class MemberError extends Error {
  constructor(code, message) {
    super(message)
    this.code = code
  }
}

const UID_RE = /^[A-Za-z0-9:_-]{1,128}$/

export function validateUid(uid) {
  if (typeof uid !== 'string' || !UID_RE.test(uid)) {
    throw new MemberError('invalid-argument', 'Ungültige Mitglieder-ID.')
  }
  return uid
}

/**
 * The caller must be signed in with a real account (not anonymous) and own roles/{uid}.role == 'admin'.
 * Returns the caller uid.
 */
export async function assertAdmin(db, auth) {
  if (!auth || !auth.uid) throw new MemberError('unauthenticated', 'Bitte melde dich an.')
  if (auth.token?.firebase?.sign_in_provider === 'anonymous') {
    throw new MemberError('permission-denied', 'Nur Admins dürfen das.')
  }
  const snap = await db.doc(`roles/${auth.uid}`).get()
  if (!snap.exists || snap.data().role !== 'admin') {
    throw new MemberError('permission-denied', 'Nur Admins dürfen das.')
  }
  return auth.uid
}

/** Shared protections: never yourself, never another admin (demote first). */
export async function assertTargetAllowed(db, callerUid, targetUid, verb) {
  if (targetUid === callerUid) {
    throw new MemberError('failed-precondition', `Du kannst dich nicht selbst ${verb}.`)
  }
  const role = await db.doc(`roles/${targetUid}`).get()
  if (role.exists && role.data().role === 'admin') {
    throw new MemberError(
      'failed-precondition',
      `Admins können nicht ${verb} werden. Ändere zuerst die Rolle.`,
    )
  }
}

async function authUser(auth, uid) {
  try {
    return await auth.getUser(uid)
  } catch (e) {
    if (e?.code === 'auth/user-not-found') return null
    throw e
  }
}

/** Writes an audit entry (no PII: uids and the action only). Returns the document reference. */
async function audit(db, entry) {
  const ref = db.collection('auditLog').doc()
  await ref.set({ ...entry, at: FieldValue.serverTimestamp() })
  return ref
}

/** Deletes `refs` in bulk batches of 400. */
async function deleteAll(db, refs) {
  let n = 0
  for (let i = 0; i < refs.length; i += 400) {
    const batch = db.batch()
    for (const r of refs.slice(i, i + 400)) batch.delete(r)
    await batch.commit()
    n += Math.min(400, refs.length - i)
  }
  return n
}

/**
 * Removes everything the app stores about a uid. Idempotent: running it again (retry after a
 * partial failure, or the Auth onDelete trigger after deleteMember) finds nothing and succeeds.
 *
 * No collection-group index is needed: tournaments are few, so we visit each one and use
 * single-field queries inside it (automatic collection-scope indexes).
 */
export async function purgeUserData(db, uid) {
  validateUid(uid)
  const counts = { games: 0, participants: 0, entries: 0, markerAnonymised: 0, liveGames: 0, keptLastAdminRole: 0 }

  // played games: playedGames/{uid} + subcollection playedGames/{uid}/{uid}/*
  const games = await db.collection(`playedGames/${uid}/${uid}`).count().get()
  counts.games = games.data().count
  await db.recursiveDelete(db.doc(`playedGames/${uid}`))

  await db.recursiveDelete(db.doc(`users/${uid}`))
  await db.doc(`publicStats/${uid}`).delete()
  await db.doc(`memberClaims/${uid}`).delete() // club membership claim (feature/member-confirm)

  // tournaments
  const tournaments = await db.collection('tournaments').listDocuments()
  for (const t of tournaments) {
    const part = await t.collection('participants').doc(uid).get()
    if (part.exists) {
      await part.ref.delete()
      counts.participants++
    }
    const mine = await t.collection('entries').where('uid', '==', uid).get()
    counts.entries += await deleteAll(db, mine.docs.map((d) => d.ref))
    // entries of OTHER players that this member marked: keep them, drop the name only
    const marked = await t.collection('entries').where('markerUid', '==', uid).get()
    for (const d of marked.docs) {
      if (d.data().markerName !== DELETED_MARKER_NAME) {
        await d.ref.update({ markerName: DELETED_MARKER_NAME })
        counts.markerAnonymised++
      }
    }
  }

  // shared live games the member hosted (they expire after 25 h anyway)
  const live = await db.collection('liveGames').where('hostUid', '==', uid).get()
  counts.liveGames = await deleteAll(db, live.docs.map((d) => d.ref))

  // role and lock last: the lock keeps blocking writes while the rest is being removed
  const keptRole = await dropRoleUnlessLastAdmin(db, uid)
  await db.doc(`locks/${uid}`).delete()
  counts.keptLastAdminRole = keptRole ? 1 : 0
  return counts
}

/**
 * Deletes roles/{uid} – unless it is the only remaining admin role. The Auth account of a user who deleted
 * themselves is already gone, but the role doc then stays as a marker that the club has no other admin
 * (it is listed as "Unbekannt (kein Profil)" in the member list). The app itself refuses the
 * self-deletion of the last admin beforehand (lib/lastAdmin.js); this is the safety net in the
 * cleanup trigger. Returns true when the role was kept.
 */
export async function dropRoleUnlessLastAdmin(db, uid) {
  return db.runTransaction(async (tx) => {
    const ref = db.doc(`roles/${uid}`)
    const snap = await tx.get(ref)
    if (!snap.exists) return false
    if (snap.data().role === 'admin') {
      const admins = await tx.get(db.collection('roles').where('role', '==', 'admin'))
      if (!admins.docs.some((d) => d.id !== uid)) return true
    }
    tx.delete(ref)
    return false
  })
}

/**
 * Callable logic: full deletion of another member.
 *  1. checks (admin, not self, not another admin)
 *  2. audit entry (status 'started')
 *  3. lock doc (blocks writes through the rules) + Auth: disable + revoke refresh tokens
 *  4. purge all data
 *  5. delete the Auth user (a missing user is fine -> idempotent)
 *  6. audit entry -> 'done' with counters
 */
export async function deleteMember({ db, auth }, caller, targetUid) {
  const callerUid = await assertAdmin(db, caller)
  validateUid(targetUid)
  await assertTargetAllowed(db, callerUid, targetUid, 'löschen')

  const log = await audit(db, { action: 'delete_member', targetUid, by: callerUid, status: 'started' })
  try {
    await db.doc(`locks/${targetUid}`).set({
      reason: 'Löschung läuft',
      lockedAt: FieldValue.serverTimestamp(),
      lockedBy: callerUid,
      authDisabled: true,
    })
    const user = await authUser(auth, targetUid)
    if (user) {
      await auth.updateUser(targetUid, { disabled: true })
      await auth.revokeRefreshTokens(targetUid)
    }
    const counts = await purgeUserData(db, targetUid)
    if (user) {
      try {
        await auth.deleteUser(targetUid)
      } catch (e) {
        if (e?.code !== 'auth/user-not-found') throw e
      }
    }
    const publicCounts = { ...counts }
    delete publicCounts.keptLastAdminRole // internal flag, not part of the callable result / audit
    await log.update({ status: 'done', authUserDeleted: Boolean(user), ...publicCounts })
    return { ok: true, authUserDeleted: Boolean(user), ...publicCounts }
  } catch (e) {
    await log.update({ status: 'failed', error: String(e?.code || e?.message || e).slice(0, 200) }).catch(() => {})
    if (e instanceof MemberError) throw e
    throw new MemberError('internal', 'Löschen unvollständig. Bitte erneut versuchen, das ist gefahrlos möglich.')
  }
}

/**
 * Callable logic: lock / unlock. Keeps the Firestore lock doc (what the rules enforce) and, in
 * addition, disables the Auth account so the member cannot log in at all.
 */
export async function setMemberDisabled({ db, auth }, caller, targetUid, disabled, reason = '') {
  const callerUid = await assertAdmin(db, caller)
  validateUid(targetUid)
  if (typeof disabled !== 'boolean') throw new MemberError('invalid-argument', 'Ungültige Anfrage.')
  await assertTargetAllowed(db, callerUid, targetUid, disabled ? 'sperren' : 'entsperren')
  if (typeof reason !== 'string') throw new MemberError('invalid-argument', 'Ungültiger Grund.')
  const cleanReason = reason.trim().slice(0, 200)

  const user = await authUser(auth, targetUid)
  if (disabled) {
    // lock doc first (it is the guard the rules check), then the Auth account
    await db.doc(`locks/${targetUid}`).set({
      reason: cleanReason,
      lockedAt: FieldValue.serverTimestamp(),
      lockedBy: callerUid,
      authDisabled: Boolean(user),
    })
    if (user) {
      await auth.updateUser(targetUid, { disabled: true })
      await auth.revokeRefreshTokens(targetUid)
    }
  } else {
    if (user) await auth.updateUser(targetUid, { disabled: false })
    await db.doc(`locks/${targetUid}`).delete()
  }
  await audit(db, { action: disabled ? 'lock_member' : 'unlock_member', targetUid, by: callerUid, status: 'done' })
  return { ok: true, disabled, authDisabled: disabled && Boolean(user) }
}
