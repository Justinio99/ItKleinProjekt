// Firestore rules tests (emulator). Run from minigolf/:
//   npm i --no-save @firebase/rules-unit-testing
//   npx firebase-tools emulators:exec --only firestore --project demo-minigolf "node tests/rules/firestore.rules.check.mjs"
// Needs Java. Not part of 'npm run lint/build'.
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing'
import { readFileSync } from 'node:fs'
import { doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, collection, serverTimestamp, Timestamp } from 'firebase/firestore'

const env = await initializeTestEnvironment({
  projectId: 'demo-minigolf',
  firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 },
})
let pass = 0, fail = 0
const t = async (name, p, expectOk = true) => {
  try { await (expectOk ? assertSucceeds(p) : assertFails(p)); pass++; console.log('ok  ', name) }
  catch (e) { fail++; console.log('FAIL', name, String(e.message).slice(0, 120)) }
}
const ctx = (uid, extra = {}) => env.authenticatedContext(uid, extra).firestore()
const anon = env.authenticatedContext('anon1', { firebase: { sign_in_provider: 'anonymous' } }).firestore()
const hits = Array(18).fill(2) // 36
const now = new Date()
const start = Timestamp.fromDate(new Date(now.getTime() - 86400000))
const end = Timestamp.fromDate(new Date(now.getTime() + 86400000))

await env.withSecurityRulesDisabled(async (c) => {
  const d = c.firestore()
  await setDoc(doc(d, 'roles/adm'), { role: 'admin', grantedBy: 'console', grantedAt: Timestamp.now() })
  await setDoc(doc(d, 'roles/adm2'), { role: 'admin', grantedBy: 'console', grantedAt: Timestamp.now() })
  await setDoc(doc(d, 'roles/lead'), { role: 'turnierleiter', grantedBy: 'adm', grantedAt: Timestamp.now() })
  await setDoc(doc(d, 'users/mem'), { firstname: 'M', lastname: 'M' })
  await setDoc(doc(d, 'users/bob'), { firstname: 'B', lastname: 'B' })
  await setDoc(doc(d, 'tournaments/t1'), { name: 'T', description: '', startAt: start, endAt: end, countedRounds: 2, status: 'offen', createdBy: 'adm' })
  for (const u of ['mem', 'bob', 'cheat']) await setDoc(doc(d, `tournaments/t1/participants/${u}`), { uid: u, displayName: u, joinedAt: Timestamp.now() })
})

const T = (over = {}) => ({ name: 'Cup', description: 'x', startAt: start, endAt: end, countedRounds: 2, status: 'geplant', createdBy: 'lead', createdAt: serverTimestamp(), updatedAt: serverTimestamp(), ...over })
const entry = (uid, over = {}) => ({ uid, displayName: uid, hits, total: 36, aces: 0, source: 'turniermodus', sourceGameId: '1', playedAt: serverTimestamp(), createdAt: serverTimestamp(), status: 'pending_marker', markerUid: 'bob', markerName: 'bob', flags: [], ...over })

// ---- roles
await t('member reads own role doc (none)', getDoc(doc(ctx('mem'), 'roles/mem')))
await t('lead reads own role', getDoc(doc(ctx('lead'), 'roles/lead')))
await t('member cannot read others role', getDoc(doc(ctx('mem'), 'roles/lead')), false)
await t('member cannot list roles', getDocs(collection(ctx('mem'), 'roles')), false)
await t('admin reads any role', getDoc(doc(ctx('adm'), 'roles/lead')))
await t('admin lists roles', getDocs(collection(ctx('adm'), 'roles')))
await t('member cannot self-grant admin', setDoc(doc(ctx('mem'), 'roles/mem'), { role: 'admin', grantedBy: 'mem', grantedAt: serverTimestamp() }), false)
await t('turnierleiter cannot grant roles', setDoc(doc(ctx('lead'), 'roles/mem'), { role: 'turnierleiter', grantedBy: 'lead', grantedAt: serverTimestamp() }), false)
await t('admin grants turnierleiter', setDoc(doc(ctx('adm'), 'roles/granted'), { role: 'turnierleiter', grantedBy: 'adm', grantedAt: serverTimestamp() }))
await t('admin cannot grant self / change own role', setDoc(doc(ctx('adm'), 'roles/adm'), { role: 'turnierleiter', grantedBy: 'adm', grantedAt: serverTimestamp() }), false)
await t('admin cannot delete own role', deleteDoc(doc(ctx('adm'), 'roles/adm')), false)
await t('admin can demote other admin', deleteDoc(doc(ctx('adm'), 'roles/adm2')))
await t('invalid role value rejected', setDoc(doc(ctx('adm'), 'roles/bob'), { role: 'superuser', grantedBy: 'adm', grantedAt: serverTimestamp() }), false)
await t('grantedBy must be caller', setDoc(doc(ctx('adm'), 'roles/bob'), { role: 'admin', grantedBy: 'x', grantedAt: serverTimestamp() }), false)
await t('anonymous cannot read roles', getDoc(doc(anon, 'roles/anon1')), false)
// ---- users
await t('admin reads other users doc', getDoc(doc(ctx('adm'), 'users/bob')))
await t('admin lists users', getDocs(collection(ctx('adm'), 'users')))
await t('member cannot read other user', getDoc(doc(ctx('mem'), 'users/bob')), false)
await t('member cannot list users', getDocs(collection(ctx('mem'), 'users')), false)
await t('member reads own user', getDoc(doc(ctx('bob'), 'users/bob')))
await t('admin cannot write other user', setDoc(doc(ctx('adm'), 'users/bob'), { firstname: 'X' }), false)
// ---- tournaments
await t('member cannot create tournament', setDoc(doc(ctx('cheat'), 'tournaments/new1'), T({ createdBy: 'cheat' })), false)
await t('anon cannot read tournaments', getDoc(doc(anon, 'tournaments/t1')), false)
await t('member reads tournament', getDoc(doc(ctx('cheat'), 'tournaments/t1')))
await t('turnierleiter creates tournament', setDoc(doc(ctx('lead'), 'tournaments/new2'), T()))
await t('turnierleiter closes tournament', updateDoc(doc(ctx('lead'), 'tournaments/new2'), { status: 'abgeschlossen', updatedAt: serverTimestamp() }))
await t('turnierleiter cannot delete tournament', deleteDoc(doc(ctx('lead'), 'tournaments/new2')), false)
await t('admin deletes tournament', deleteDoc(doc(ctx('adm'), 'tournaments/new2')))
await t('member cannot update tournament', updateDoc(doc(ctx('plain'), 'tournaments/t1'), { status: 'abgeschlossen', updatedAt: serverTimestamp() }), false)
// ---- entries
const E = (c, id) => doc(c, `tournaments/t1/entries/${id}`)
await t('member submits pending entry', setDoc(E(ctx('cheat'), 'cheat_t_1'), entry('cheat')))
await t('cannot create confirmed entry', setDoc(E(ctx('cheat'), 'cheat_t_2'), entry('cheat', { status: 'confirmed' })), false)
await t('marker cannot be self', setDoc(E(ctx('cheat'), 'cheat_t_3'), entry('cheat', { markerUid: 'cheat' })), false)
await t('marker must be participant', setDoc(E(ctx('cheat'), 'cheat_t_4'), entry('cheat', { markerUid: 'nobody' })), false)
await t('cannot submit for others', setDoc(E(ctx('cheat'), 'bob_t_5'), entry('bob')), false)
await t('total must match', setDoc(E(ctx('cheat'), 'cheat_t_6'), entry('cheat', { total: 20 })), false)
await t('anonymous cannot submit', setDoc(E(anon, 'anon1_t_1'), entry('anon1')), false)
await t('invalid flag rejected', setDoc(E(ctx('cheat'), 'cheat_t_7'), entry('cheat', { flags: ['x'] })), false)
await t('flagged entry creation ok', setDoc(E(ctx('cheat'), 'cheat_t_8'), entry('cheat', { flags: ['erste_runde'], markerUid: 'mem', markerName: 'mem' })))
await t('handicap optional ok', setDoc(E(ctx('cheat'), 'cheat_t_9'), entry('cheat', { handicap: 4.5 })))
await t('handicap out of range', setDoc(E(ctx('cheat'), 'cheat_t_10'), entry('cheat', { handicap: 99 })), false)
// transitions
await t('player cannot confirm own entry', updateDoc(E(ctx('cheat'), 'cheat_t_1'), { status: 'confirmed', markedAt: serverTimestamp() }), false)
await t('other member cannot confirm', updateDoc(E(ctx('mem'), 'cheat_t_1'), { status: 'confirmed', markedAt: serverTimestamp() }), false)
await t('marker cannot change hits', updateDoc(E(ctx('bob'), 'cheat_t_1'), { status: 'confirmed', markedAt: serverTimestamp(), total: 1 }), false)
await t('marker confirms unflagged -> confirmed', updateDoc(E(ctx('bob'), 'cheat_t_1'), { status: 'confirmed', markedAt: serverTimestamp() }))
await t('marker cannot re-decide confirmed', updateDoc(E(ctx('bob'), 'cheat_t_1'), { status: 'rejected', markedAt: serverTimestamp() }), false)
await t('marker cannot skip review on flagged (confirmed)', updateDoc(E(ctx('mem'), 'cheat_t_8'), { status: 'confirmed', markedAt: serverTimestamp() }), false)
await t('marker confirms flagged -> review', updateDoc(E(ctx('mem'), 'cheat_t_8'), { status: 'review', markedAt: serverTimestamp() }))
await t('marker cannot resolve review', updateDoc(E(ctx('mem'), 'cheat_t_8'), { status: 'confirmed', markedAt: serverTimestamp() }), false)
await t('player cannot resolve own review', updateDoc(E(ctx('cheat'), 'cheat_t_8'), { status: 'confirmed', reviewedBy: 'cheat', reviewedAt: serverTimestamp() }), false)
await t('member cannot resolve review', updateDoc(E(ctx('bob'), 'cheat_t_8'), { status: 'confirmed', reviewedBy: 'bob', reviewedAt: serverTimestamp() }), false)
await t('turnierleiter approves review with note', updateDoc(E(ctx('lead'), 'cheat_t_8'), { status: 'confirmed', reviewedBy: 'lead', reviewedAt: serverTimestamp(), reviewNote: 'ok, Zähler bestätigt' }))
await t('marker rejects pending', (async () => { await setDoc(E(ctx('cheat'), 'cheat_t_11'), entry('cheat', { sourceGameId: '11' })); await updateDoc(E(ctx('bob'), 'cheat_t_11'), { status: 'rejected', markedAt: serverTimestamp() }) })())
await t('review: leader cannot approve own entry', (async () => {
  await env.withSecurityRulesDisabled(async (c) => setDoc(doc(c.firestore(), 'tournaments/t1/participants/lead'), { uid: 'lead', displayName: 'lead', joinedAt: Timestamp.now() }))
  await setDoc(E(ctx('lead'), 'lead_t_1'), entry('lead', { flags: ['viele_asse'] }))
  await updateDoc(E(ctx('bob'), 'lead_t_1'), { status: 'review', markedAt: serverTimestamp() })
  await updateDoc(E(ctx('lead'), 'lead_t_1'), { status: 'confirmed', reviewedBy: 'lead', reviewedAt: serverTimestamp() })
})(), false)
await t('admin can resolve that one', updateDoc(E(ctx('adm'), 'lead_t_1'), { status: 'rejected', reviewedBy: 'adm', reviewedAt: serverTimestamp() }))
// deletes
await t('player cannot delete confirmed own entry', deleteDoc(E(ctx('cheat'), 'cheat_t_1')), false)
await t('player can withdraw rejected own entry', deleteDoc(E(ctx('cheat'), 'cheat_t_11')))
await t('player can withdraw pending own entry', (async () => { await setDoc(E(ctx('cheat'), 'cheat_t_12'), entry('cheat', { sourceGameId: '12' })); await deleteDoc(E(ctx('cheat'), 'cheat_t_12')) })())
await t('turnierleiter removes invalid entry', deleteDoc(E(ctx('lead'), 'cheat_t_1')))
await t('member cannot delete others entry', deleteDoc(E(ctx('plain'), 'cheat_t_9')), false)
// existing owner rules
await t('playedGames own ok', setDoc(doc(ctx('mem'), 'playedGames/mem/mem/g1'), { caclHits: 40 }))
await t('playedGames other denied', getDoc(doc(ctx('adm'), 'playedGames/mem/mem/g1')), false)
// publicStats (feature/stats-badges) still works in the union
const ps = { displayName: 'Mem', rounds: 1, avg: 40, best: 40, holeAvg: Array(18).fill(2), aces: 0, updatedAt: serverTimestamp() }
await t('publicStats own write ok', setDoc(doc(ctx('plain'), 'publicStats/plain'), ps))
await t('publicStats other write denied', setDoc(doc(ctx('mem'), 'publicStats/plain'), ps), false)
await t('publicStats signed-in read ok', getDoc(doc(ctx('mem'), 'publicStats/plain')))
// anonymous users (QR games): liveGames yes, everything else no
const an = env.authenticatedContext('anon9', { firebase: { sign_in_provider: 'anonymous' } }).firestore()
await t('anonymous: publicStats read denied', getDoc(doc(an, 'publicStats/plain')), false)
await t('anonymous: publicStats write denied', setDoc(doc(an, 'publicStats/anon9'), ps), false)
await t('anonymous: users write denied', setDoc(doc(an, 'users/anon9'), { firstname: 'x' }), false)
await t('anonymous: playedGames write denied', setDoc(doc(an, 'playedGames/anon9/anon9/g'), { caclHits: 1 }), false)
await t('anonymous: tournaments read denied', getDoc(doc(an, 'tournaments/t1')), false)
await t('anonymous: roles read denied', getDoc(doc(an, 'roles/anon9')), false)
await t('unauthenticated: users read denied', getDoc(doc(env.unauthenticatedContext().firestore(), 'users/bob')), false)
await t('unauthenticated: tournaments read denied', getDoc(doc(env.unauthenticatedContext().firestore(), 'tournaments/t1')), false)
// ---- badge system: featureUse + badgeMeta live on the owner's users/{uid} doc (no rules change)
await t('owner merges featureUse + badgeMeta', setDoc(doc(ctx('bob'), 'users/bob'), { featureUse: { share_image: Date.now() }, badgeMeta: { announced: { first_round: 1 }, seen: {} } }, { merge: true }))
await t('owner creates users doc with featureUse only (merge)', setDoc(doc(ctx('fresh'), 'users/fresh'), { featureUse: { qr_join: Date.now() } }, { merge: true }))
await t('other member cannot write featureUse', setDoc(doc(ctx('mem'), 'users/bob'), { featureUse: { qr_host: 1 } }, { merge: true }), false)
await t('admin cannot write another users featureUse', setDoc(doc(ctx('adm'), 'users/bob'), { featureUse: { qr_host: 1 } }, { merge: true }), false)
await t('anonymous cannot write featureUse', setDoc(doc(an, 'users/anon9'), { featureUse: { qr_join: 1 } }, { merge: true }), false)
// ---- live leaderboard (/turniere/:id/live) reads tournament + entries + participants in realtime
const unauth = env.unauthenticatedContext().firestore()
await t('live view: signed-in account lists entries', getDocs(collection(ctx('mem'), 'tournaments/t1/entries')))
await t('live view: signed-in account lists participants', getDocs(collection(ctx('mem'), 'tournaments/t1/participants')))
await t('live view: turnierleiter (TV account) lists entries', getDocs(collection(ctx('lead'), 'tournaments/t1/entries')))
await t('live view: anonymous cannot list entries', getDocs(collection(an, 'tournaments/t1/entries')), false)
await t('live view: anonymous cannot list participants', getDocs(collection(an, 'tournaments/t1/participants')), false)
await t('live view: unauthenticated cannot list entries', getDocs(collection(unauth, 'tournaments/t1/entries')), false)
await t('live view: unauthenticated cannot list participants', getDocs(collection(unauth, 'tournaments/t1/participants')), false)
console.log(`\n${pass} passed, ${fail} failed`)
await env.cleanup()
process.exit(fail ? 1 : 0)
