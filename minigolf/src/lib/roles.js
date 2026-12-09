// Role system (MBM-4).
//
// Firestore: roles/{uid} = { role: 'admin' | 'turnierleiter', grantedBy, grantedAt }
//   - no document            => 'mitglied' (any logged-in, non-anonymous user)
//   - logged out / anonymous => 'gast' (never reads Firestore for the role)
// The first admin is created by hand in the Firebase console (see README / report).
// The old admins/{uid} collection of the first tournament iteration is dropped (it was
// never deployed to the live project).

import { assertOnline, readDoc } from './offline'

export const ROLE = {
  guest: 'gast',
  member: 'mitglied',
  leader: 'turnierleiter',
  admin: 'admin',
}
export const ROLE_LABELS = {
  gast: 'Gast',
  mitglied: 'Mitglied',
  turnierleiter: 'Turnierleiter',
  admin: 'Admin',
}
/** Roles that can be stored in roles/{uid}. */
export const ASSIGNABLE = ['admin', 'turnierleiter']

const LEVEL = { gast: 0, mitglied: 1, turnierleiter: 2, admin: 3 }

/** What a role may do. Guests can play locally, join QR live games and share results. */
const ACTIONS = {
  play: 'gast',
  joinQr: 'gast',
  share: 'gast',
  save: 'mitglied', // save rounds to the account
  stats: 'mitglied',
  account: 'mitglied',
  compare: 'mitglied', // club comparison
  'tournament.view': 'mitglied',
  'tournament.join': 'mitglied',
  'tournament.submit': 'mitglied',
  'tournament.manage': 'turnierleiter', // create / edit / close
  'tournament.review': 'turnierleiter', // resolve flagged rounds, remove entries
  'tournament.delete': 'admin',
  'roles.manage': 'admin',
  'holes.edit': 'admin', // Bahn-Infos (Texte, Fotos); Turnierleiter bewusst nicht
  // Member management (list, edit, lock, CSV). Admin only: users/{uid} contains personal data and
  // the rules only let admins list it, so Turnierleiter get no access (not even read-only).
  'members.manage': 'admin',
  'usage.view': 'admin', // anonymous usage statistics (usageStats), /admin/statistik
}

/** Friendly German sentence part for "Melde dich an, um …". */
export const ACTION_PROMPTS = {
  save: 'deine Runden zu speichern',
  stats: 'deine Statistik zu sehen',
  compare: 'dich mit anderen Klubmitgliedern zu vergleichen',
  'tournament.view': 'an Klub-Turnieren teilzunehmen',
  'tournament.join': 'an Klub-Turnieren teilzunehmen',
  'tournament.submit': 'Turnierrunden einzureichen',
  'tournament.manage': 'Turniere zu verwalten',
  'roles.manage': 'Rollen zu verwalten',
  'holes.edit': 'Bahn-Infos zu bearbeiten',
  'members.manage': 'Mitglieder zu verwalten',
  'usage.view': 'die Nutzungsstatistik zu sehen',
  account: 'dein Konto zu verwalten',
}

export function roleAllows(role, action) {
  const need = ACTIONS[action]
  if (!need) return false
  return LEVEL[role] >= LEVEL[need]
}

/** Computes the effective role from the auth user and the stored role doc value. */
export function effectiveRole(user, storedRole) {
  if (!user || user.isAnonymous) return ROLE.guest
  if (storedRole === ROLE.admin || storedRole === ROLE.leader) return storedRole
  return ROLE.member
}

// ------------------------------------------------------------- Firestore

async function fs() {
  const [{ db }, f] = await Promise.all([import('./firebaseDb'), import('firebase/firestore')])
  return { db, ...f }
}

export async function fetchStoredRole(uid) {
  if (!uid) return null
  const { db, doc } = await fs()
  const snap = await readDoc(doc(db, 'roles', uid)) // offline: from the local cache
  return snap.exists() ? snap.data().role || null : null
}

/**
 * Own lock (locks/{uid}, written by admins only). Returns { reason, lockedAt } or null.
 * Resolves to null when the document does not exist; throws when the rules are not deployed yet.
 */
export async function fetchLock(uid) {
  if (!uid) return null
  const { db, doc, getDoc } = await fs()
  const snap = await getDoc(doc(db, 'locks', uid))
  if (!snap.exists()) return null
  const d = snap.data()
  return { reason: d.reason || '', lockedAt: d.lockedAt?.toMillis?.() ?? null }
}

/** Admin only: all users (users/{uid}) joined with roles/{uid}. */
export async function listMembersWithRoles() {
  const { db, collection, getDocs } = await fs()
  const [users, roles] = await Promise.all([
    getDocs(collection(db, 'users')),
    getDocs(collection(db, 'roles')),
  ])
  const byUid = new Map()
  for (const d of users.docs) {
    const u = d.data()
    byUid.set(d.id, {
      uid: d.id,
      name: [u.firstname, u.lastname].filter(Boolean).join(' ').trim() || 'Ohne Namen',
      isClubMember: Boolean(u.isClubMember),
      role: null,
      grantedAt: null,
    })
  }
  for (const d of roles.docs) {
    const r = d.data()
    const row = byUid.get(d.id) || { uid: d.id, name: 'Unbekannt (kein Profil)', isClubMember: false }
    row.role = r.role
    row.grantedBy = r.grantedBy
    row.grantedAt = r.grantedAt
    byUid.set(d.id, row)
  }
  return [...byUid.values()]
}

/** Admin only. The rules additionally forbid changing your own role doc. */
export async function assignRole(uid, role, byUid) {
  assertOnline()
  if (!ASSIGNABLE.includes(role)) throw new Error('Ungültige Rolle.')
  if (uid === byUid) throw new Error('Du kannst deine eigene Rolle nicht ändern.')
  const { db, doc, setDoc, serverTimestamp } = await fs()
  await setDoc(doc(db, 'roles', uid), { role, grantedBy: byUid, grantedAt: serverTimestamp() })
}

/** Admin only: back to plain member. Refuses to remove your own role (last-admin protection). */
export async function removeRole(uid, byUid) {
  assertOnline()
  if (uid === byUid) throw new Error('Du kannst deine eigene Rolle nicht entfernen.')
  const { db, doc, deleteDoc } = await fs()
  await deleteDoc(doc(db, 'roles', uid))
}
