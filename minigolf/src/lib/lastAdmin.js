// Last-admin protection for the SELF-deletion in "Mein Konto".
// An admin may only delete their own account when at least one other admin exists.
//
// Pure decision logic (unit-tested) plus the Firestore reads.
//   roles: iterable of { id, data: { role } }   – readable/listable by admins only (firestore.rules)

export const LAST_ADMIN_MESSAGE =
  'Du bist der letzte Admin. Ernenne zuerst ein anderes Mitglied zum Admin, danach kannst du dein Konto löschen.'
export const ADMIN_CHECK_FAILED_MESSAGE =
  'Es konnte nicht geprüft werden, ob du der letzte Admin bist. Bitte versuche es später nochmals.'

/**
 * @param {string} uid                the user who wants to delete their account
 * @param {Array<{id: string, data: {role?: string}}>} roleDocs  all roles documents
 */
export function isLastAdmin(uid, roleDocs) {
  const admins = [...roleDocs].filter((d) => d?.data?.role === 'admin').map((d) => d.id)
  return admins.includes(uid) && admins.length <= 1
}

async function fs() {
  const [{ db }, f] = await Promise.all([import('./firebaseDb'), import('firebase/firestore')])
  return { db, ...f }
}

/**
 * Resolves to true when `uid` is an admin and nobody else is.
 * Reads the own role first (cheap, allowed for everyone); only admins list all roles.
 * Throws when the check cannot be done (offline, rules) – callers should refuse the deletion then.
 */
export async function checkLastAdmin(uid) {
  const { db, doc, getDoc, collection, getDocs } = await fs()
  const own = await getDoc(doc(db, 'roles', uid))
  if (!own.exists() || own.data().role !== 'admin') return false
  const all = await getDocs(collection(db, 'roles'))
  return isLastAdmin(uid, all.docs.map((d) => ({ id: d.id, data: d.data() })))
}
