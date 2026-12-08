// Firestore access for the admin member management (all admin-only, enforced by firestore.rules).
//   users/{uid}        name, club flags (admin may edit firstname, lastname, isClubMember, clubOptIn=false)
//   roles/{uid}        see lib/roles.js (assignRole / removeRole)
//   locks/{uid}        { reason, lockedAt, lockedBy } – written only by admins, owner can only read it
//   publicStats/{uid}  club ranking entry (admin may delete = "aus der Rangliste entfernen")
import { buildMemberRows } from './members'

async function fs() {
  const [{ db }, f] = await Promise.all([import('./firebaseDb'), import('firebase/firestore')])
  return { db, ...f }
}

const ms = (v) => (v && typeof v.toMillis === 'function' ? v.toMillis() : null)

function pack(snap) {
  return snap.docs.map((d) => {
    const data = d.data()
    for (const k of ['lockedAt', 'updatedAt', 'grantedAt']) if (k in data) data[k] = ms(data[k])
    return { id: d.id, data }
  })
}

/** All accounts joined with role, lock and (opt-in) stats. Throws when the rules deny it. */
export async function loadMembers() {
  const { db, collection, getDocs } = await fs()
  const [users, roles, locks, stats] = await Promise.all([
    getDocs(collection(db, 'users')),
    getDocs(collection(db, 'roles')),
    // locks / publicStats are optional: while the new rules are not deployed they are denied.
    getDocs(collection(db, 'locks')).catch(() => null),
    getDocs(collection(db, 'publicStats')).catch(() => null),
  ])
  return {
    rows: buildMemberRows({
      users: pack(users),
      roles: pack(roles),
      locks: locks ? pack(locks) : [],
      stats: stats ? pack(stats) : [],
    }),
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
  const [users, roles, locks, stats] = await Promise.all([get('users'), get('roles'), get('locks'), get('publicStats')])
  const norm = (arr) =>
    arr.map(({ id, data }) => {
      const d = { ...data }
      for (const k of ['lockedAt', 'updatedAt']) if (k in d) d[k] = ms(d[k])
      return { id, data: d }
    })
  if (!users.length && !roles.length) return null
  return buildMemberRows({ users: norm(users), roles: norm(roles), locks: norm(locks), stats: norm(stats) })[0]
}

/** Admin: name + club-member flag. */
export async function saveMemberProfile(uid, { firstname, lastname, isClubMember }) {
  const { db, doc, updateDoc } = await fs()
  await updateDoc(doc(db, 'users', uid), {
    firstname: String(firstname).trim(),
    lastname: String(lastname).trim(),
    isClubMember: Boolean(isClubMember),
  })
}

/** Admin: opt out of the club ranking – sets clubOptIn=false and deletes the public entry. */
export async function removeFromRanking(uid) {
  const { db, doc, updateDoc, deleteDoc } = await fs()
  await updateDoc(doc(db, 'users', uid), { clubOptIn: false })
  await deleteDoc(doc(db, 'publicStats', uid))
}

/** Admin: lock an account (never yourself, never another admin – the rules enforce both). */
export async function lockMember(uid, reason, byUid) {
  if (uid === byUid) throw new Error('Du kannst dich nicht selbst sperren.')
  const { db, doc, setDoc, serverTimestamp } = await fs()
  await setDoc(doc(db, 'locks', uid), {
    reason: String(reason || '').trim().slice(0, 200),
    lockedAt: serverTimestamp(),
    lockedBy: byUid,
  })
}

export async function unlockMember(uid, byUid) {
  if (uid === byUid) throw new Error('Du kannst dich nicht selbst entsperren.')
  const { db, doc, deleteDoc } = await fs()
  await deleteDoc(doc(db, 'locks', uid))
}
