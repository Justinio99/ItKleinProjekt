// Cloud Functions for Minigolf Bern-Waldau – region europe-west6 (Zurich), runtime Node 22.
//
//   deleteMember          callable (v2)  admin: delete another member completely
//   setMemberDisabled     callable (v2)  admin: lock/unlock = Firestore lock doc + Auth disabled
//   cleanupDeletedUser    auth onDelete (v1, there is no v2 equivalent): removes the data that a
//                         user who deleted THEMSELVES leaves behind (roles, tournament entries, …)
import { initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { FieldValue, getFirestore } from 'firebase-admin/firestore'
import { HttpsError, onCall } from 'firebase-functions/v2/https'
import { logger } from 'firebase-functions/v2'
import * as functionsV1 from 'firebase-functions/v1'
import * as members from './lib/members.js'

const { MemberError, REGION, purgeUserData, validateUid } = members

initializeApp()
const db = getFirestore()
const auth = getAuth()

const OPTIONS = { region: REGION, maxInstances: 5, memory: '256MiB' }

function wrap(fn) {
  return async (request) => {
    try {
      return await fn(request)
    } catch (e) {
      if (e instanceof MemberError) throw new HttpsError(e.code, e.message)
      logger.error('unexpected error', e)
      throw new HttpsError('internal', 'Unerwarteter Fehler. Bitte erneut versuchen.')
    }
  }
}

export const deleteMember = onCall(
  { ...OPTIONS, timeoutSeconds: 300 },
  wrap((request) => members.deleteMember({ db, auth }, request.auth, request.data?.uid)),
)

export const setMemberDisabled = onCall(
  OPTIONS,
  wrap((request) =>
    members.setMemberDisabled({ db, auth }, request.auth, request.data?.uid, request.data?.disabled, request.data?.reason),
  ),
)

// Runs for every deleted Auth user: self-deletion from "Mein Konto" and deleteMember alike.
// purgeUserData is idempotent, so the second run after deleteMember just finds nothing.
export const cleanupDeletedUser = functionsV1
  .region(REGION)
  .runWith({ timeoutSeconds: 300, memory: '256MB' })
  .auth.user()
  .onDelete(async (user) => {
    try {
      validateUid(user.uid)
      const counts = await purgeUserData(db, user.uid)
      logger.info('cleaned up data of a deleted account', counts)
      if (counts.keptLastAdminRole) {
        logger.warn('the deleted account was the LAST admin: roles/{uid} kept', { uid: user.uid })
        await db.collection('auditLog').add({
          action: 'last_admin_self_deleted',
          targetUid: user.uid,
          by: user.uid,
          status: 'role_kept',
          at: FieldValue.serverTimestamp(),
        })
      }
    } catch (e) {
      logger.error('cleanup after account deletion failed', e)
      throw e // let the platform surface the failure; the data can be purged by retrying deleteMember
    }
  })
