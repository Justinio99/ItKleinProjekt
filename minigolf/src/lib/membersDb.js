// Firestore access for the admin member management (all admin-only, enforced by firestore.rules).
//   users/{uid}        name, club flags (admin may edit firstname, lastname, isClubMember, clubOptIn=false)
//   roles/{uid}        see lib/roles.js (assignRole / removeRole)
//   locks/{uid}        { reason, lockedAt, lockedBy[, authDisabled] } – only admins / Cloud Functions write it
//   publicStats/{uid}  club ranking entry (admin may delete = "aus der Rangliste entfernen")
import { buildMemberRows } from './members'
import { assertOnline } from './offline'
import { FunctionError, deleteMemberAccount, setMemberDisabled } from './membersFunctions'

async function fs() {
  const [{ db }, f] = await Promise.all([import('./firebaseDb'), import('firebase/firestore')])
  return { db, ...f }
}

const ms = (v) => (v && typeof v.toMillis === 'function' ? v.toMillis() : null)

function pack(snap) {
  return snap.docs.map((d) => {
    const data = d.data()
    for (const k of ['lockedAt', 'updatedAt', 'grantedAt', 'createdAt', 'confirmedAt', 'rejectedAt']) if (k in data) data[k] = ms(data[k])
    return { id: d.id, data }
  })
}

/** All accounts joined with role, lock and (opt-in) stats. Throws when the rules deny it. */
export async function loadMembers() {
  const { db, collection, getDocs } = await fs()
  const [users, roles, locks, stats, claims] = await Promise.all([
    getDocs(collection(db, 'users')),
    getDocs(collection(db, 'roles')),
    // locks / publicStats are optional: while the new rules are not deployed they are denied.
    getDocs(collection(db, 'locks')).catch(() => null),
    getDocs(collection(db, 'publicStats')).catch(() => null),
    getDocs(collection(db, 'memberClaims')).catch(() => null), // not readable with the old rules
  ])
  return {
    rows: buildMemberRows({
      users: pack(users),
      roles: pack(roles),
      locks: locks ? pack(locks) : [],
      stats: stats ? pack(stats) : [],
      claims: claims ? pack(claims) : [],
    }),
    claimsAvailable: Boolean(claims),
    locksAvailable: Boolean(locks),
    statsAvailable: Boolean(stats),
  }
}

/** One member (same row shape as the list). Returns null when neither a profile nor a role exists. */
export async function loadMember(uid) {
  const { db, doc, getDoc } = await fs()
  const get = async (col) => {
    try {
      const s = await getDoc(doc(db, col, uid))
      return s.exists() ? [{ id: uid, data: s.data() }] : []
    } catch (e) {
      if (col === 'users' || col === 'roles') throw e
      return [] // locks / publicStats: rules may not be deployed yet
    }
  }
  const [users, roles, locks, stats, claims] = await Promise.all([get('users'), get('roles'), get('locks'), get('publicStats'), get('memberClaims')])
  const norm = (arr) =>
    arr.map(({ id, data }) => {
      const d = { ...data }
      for (const k of ['lockedAt', 'updatedAt', 'createdAt', 'confirmedAt', 'rejectedAt']) if (k in d) d[k] = ms(d[k])
      return { id, data: d }
    })
  if (!users.length && !roles.length) return null
  return buildMemberRows({ users: norm(users), roles: norm(roles), locks: norm(locks), stats: norm(stats), claims: norm(claims) })[0]
}

/** Admin: name + club-member flag. */
export async function saveMemberProfile(uid, { firstname, lastname, isClubMember }) {
  assertOnline() // admin writes need the server (no silent offline queue)
  const { db, doc, updateDoc, deleteDoc } = await fs()
  await updateDoc(doc(db, 'users', uid), {
    firstname: String(firstname).trim(),
    lastname: String(lastname).trim(),
    isClubMember: Boolean(isClubMember),
  })
  // Taking the flag away also removes a left-over membership claim (so confirmers do not see a stale request).
  if (!isClubMember) await deleteDoc(doc(db, 'memberClaims', uid)).catch(() => {})
}

/** Admin: opt out of the club ranking – sets clubOptIn=false and deletes the public entry. */
export async function removeFromRanking(uid) {
  assertOnline() // admin writes need the server (no silent offline queue)
  const { db, doc, updateDoc, deleteDoc } = await fs()
  await updateDoc(doc(db, 'users', uid), { clubOptIn: false })
  await deleteDoc(doc(db, 'publicStats', uid))
}

/**
 * Admin: lock an account (never yourself, never another admin – function and rules enforce both).
 * Preferably through the Cloud Function, which also disables the Auth account (no login at all).
 * While the functions are not deployed (not found / unreachable) it falls back to writing only the
 * Firestore lock doc, which the rules enforce. Returns { viaFunction, authDisabled }.
 */
export async function lockMember(uid, reason, byUid) {
  assertOnline() // admin writes need the server (no silent offline queue)
  if (uid === byUid) throw new Error('Du kannst dich nicht selbst sperren.')
  const clean = String(reason || '').trim().slice(0, 200)
  try {
    const r = await setMemberDisabled(uid, true, clean)
    return { viaFunction: true, authDisabled: Boolean(r?.authDisabled) }
  } catch (e) {
    if (!(e instanceof FunctionError) || e.kind !== 'unavailable') throw e
  }
  const { db, doc, setDoc, serverTimestamp } = await fs()
  await setDoc(doc(db, 'locks', uid), { reason: clean, lockedAt: serverTimestamp(), lockedBy: byUid })
  return { viaFunction: false, authDisabled: false }
}

/** Admin: unlock. A lock that also disabled the Auth account needs the function to be reversed. */
export async function unlockMember(uid, byUid, { authDisabled = false } = {}) {
  assertOnline() // admin writes need the server (no silent offline queue)
  if (uid === byUid) throw new Error('Du kannst dich nicht selbst entsperren.')
  try {
    await setMemberDisabled(uid, false)
    return { viaFunction: true }
  } catch (e) {
    if (!(e instanceof FunctionError) || e.kind !== 'unavailable') throw e
    if (authDisabled) {
      throw new Error('Die Anmeldung dieses Mitglieds ist gesperrt. Zum Entsperren muss die Cloud Function erreichbar sein.', { cause: e })
    }
  }
  const { db, doc, deleteDoc } = await fs()
  await deleteDoc(doc(db, 'locks', uid))
  return { viaFunction: false }
}

/** Admin: delete the member completely (Cloud Function). Resolves to the deletion counters. */
export function deleteMember(uid) {
  assertOnline() // admin writes need the server (no silent offline queue)
  return deleteMemberAccount(uid)
}
