// Rules tests for club membership claims (users.isClubMember + memberClaims/{uid}). Run from minigolf/:
//   npm i --no-save @firebase/rules-unit-testing
//   npx firebase-tools emulators:exec --only firestore --project demo-minigolf "node tests/rules/memberclaims.rules.check.mjs"
// Needs Java. Not part of 'npm run lint/build'.
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing'
import { readFileSync } from 'node:fs'
import { doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, collection, query, where, writeBatch, serverTimestamp, Timestamp } from 'firebase/firestore'

const [EMU_HOST, EMU_PORT] = (process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080').split(':')
const env = await initializeTestEnvironment({
  projectId: 'demo-minigolf',
  firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: EMU_HOST, port: Number(EMU_PORT) },
})
let pass = 0, fail = 0
const t = async (name, p, expectOk = true) => {
  try { await (expectOk ? assertSucceeds(p) : assertFails(p)); pass++; console.log('ok  ', name) }
  catch (e) { fail++; console.log('FAIL', name, String(e.message).slice(0, 120)) }
}
const ctx = (uid) => env.authenticatedContext(uid).firestore()
const an = env.authenticatedContext('anon1', { firebase: { sign_in_provider: 'anonymous' } }).firestore()
const C = (db, uid) => doc(db, 'memberClaims', uid)
const U = (db, uid) => doc(db, 'users', uid)
const pending = () => ({ status: 'pending', displayName: 'Name', createdAt: serverTimestamp() })
const confirm = (by) => ({ status: 'confirmed', confirmedBy: by, confirmedByName: 'Wer', confirmedAt: serverTimestamp() })
const reject = (by) => ({ status: 'rejected', rejectedBy: by, rejectedByName: 'Wer', rejectedAt: serverTimestamp() })
const declare = (db, uid, extra = {}) => { const b = writeBatch(db); b.set(U(db, uid), { firstname: 'X', isClubMember: true }, { merge: true }); b.set(C(db, uid), { ...pending(), ...extra }); return b.commit() }

const seed = async () => env.withSecurityRulesDisabled(async (c) => {
  const d = c.firestore()
  await setDoc(doc(d, 'roles/adm'), { role: 'admin', grantedBy: 'console', grantedAt: Timestamp.now() })
  await setDoc(doc(d, 'roles/adm2'), { role: 'admin', grantedBy: 'console', grantedAt: Timestamp.now() })
  await setDoc(U(d, 'old'), { firstname: 'Old', lastname: 'Member', isClubMember: true })          // grandfathered: no claim doc
  await setDoc(U(d, 'old2'), { firstname: 'Old', lastname: 'Two', isClubMember: true })
  await setDoc(U(d, 'plain'), { firstname: 'Pia', lastname: 'Plain', isClubMember: false })
  await setDoc(U(d, 'plain2'), { firstname: 'Pat', lastname: 'Plain' })
  await setDoc(U(d, 'carl'), { firstname: 'Carl', lastname: 'Claim', isClubMember: true })
  await setDoc(C(d, 'carl'), { status: 'pending', displayName: 'Carl Claim', createdAt: Timestamp.now() })
  await setDoc(U(d, 'cora'), { firstname: 'Cora', lastname: 'Confirmed', isClubMember: true })
  await setDoc(C(d, 'cora'), { status: 'confirmed', displayName: 'Cora Confirmed', createdAt: Timestamp.now(), confirmedBy: 'old', confirmedByName: 'Old', confirmedAt: Timestamp.now() })
  await setDoc(U(d, 'rex'), { firstname: 'Rex', lastname: 'Rejected', isClubMember: true })
  await setDoc(C(d, 'rex'), { status: 'rejected', displayName: 'Rex Rejected', createdAt: Timestamp.now(), rejectedBy: 'old', rejectedByName: 'Old', rejectedAt: Timestamp.now() })
  await setDoc(U(d, 'orphan'), { firstname: 'Orla', lastname: 'Orphan', isClubMember: false })
  await setDoc(C(d, 'orphan'), { status: 'confirmed', displayName: 'Orla', createdAt: Timestamp.now(), confirmedBy: 'old', confirmedByName: 'Old', confirmedAt: Timestamp.now() })
  await setDoc(U(d, 'lockedm'), { firstname: 'Lou', lastname: 'Locked', isClubMember: true })
  await setDoc(doc(d, 'locks/lockedm'), { reason: 't', lockedAt: Timestamp.now(), lockedBy: 'adm' })
})
await seed()

// ---- declaring (self)
await t('new user declares: profile flag + pending claim in one batch', declare(ctx('fresh1'), 'fresh1'))
await t('declaring only the flag (no claim) is denied: existing user', updateDoc(U(ctx('plain'), 'plain'), { isClubMember: true }), false)
await t('declaring only the flag is denied: new profile doc', setDoc(U(ctx('fresh2'), 'fresh2'), { firstname: 'F', isClubMember: true }), false)
await t('profile without the flag still works (no claim needed)', setDoc(U(ctx('fresh3'), 'fresh3'), { firstname: 'F', lastname: 'G', isClubMember: false }))
await t('profile with featureUse merge still works', setDoc(U(ctx('fresh4'), 'fresh4'), { featureUse: { a: 1 } }, { merge: true }))
await t('existing flag-less user declares with a pending claim (batch)', declare(ctx('plain2'), 'plain2'))
await t('cannot create a claim as confirmed', declare(ctx('plain'), 'plain', { status: 'confirmed', confirmedBy: 'plain', confirmedByName: 'x', confirmedAt: serverTimestamp() }), false)
await t('cannot create a claim for somebody else', setDoc(C(ctx('plain'), 'carl2'), pending()), false)
await t('claim without the flag in the profile is denied', setDoc(C(ctx('orphan'), 'orphan'), pending()), false)
await t('claim with extra field is denied', declare(ctx('fresh5'), 'fresh5', { confirmedBy: 'fresh5' }), false)
await t('claim with empty name is denied', declare(ctx('fresh6'), 'fresh6', { displayName: '' }), false)
await t('anonymous cannot declare', declare(an, 'anon1'), false)
await t('old member (no claim doc) keeps writing the profile', updateDoc(U(ctx('old'), 'old'), { firstname: 'Oldie' }))
await t('old member re-sends flag true (unchanged) without claim', updateDoc(U(ctx('old'), 'old'), { isClubMember: true }))

// ---- no self-confirmation
await t('claimant cannot confirm themselves', updateDoc(C(ctx('carl'), 'carl'), confirm('carl')), false)
await t('claimant cannot confirm themselves (confirmedBy someone else)', updateDoc(C(ctx('carl'), 'carl'), confirm('old')), false)
await t('claimant cannot reject/other-status themselves', updateDoc(C(ctx('carl'), 'carl'), reject('carl')), false)
await t('admin cannot confirm their own claim', (async () => { await declare(ctx('adm'), 'adm'); await updateDoc(C(ctx('adm'), 'adm'), confirm('adm')) })(), false)
await t('claimant cannot delete the claim while the flag stays true', deleteDoc(C(ctx('carl'), 'carl')), false)

// ---- who may confirm
await t('non-member cannot confirm', updateDoc(C(ctx('plain'), 'carl'), confirm('plain')), false)
await t('pending claimant cannot confirm others', (async () => { await declare(ctx('c2'), 'c2'); await updateDoc(C(ctx('c2'), 'carl'), confirm('c2')) })(), false)
await t('rejected claimant cannot confirm others', updateDoc(C(ctx('rex'), 'carl'), confirm('rex')), false)
await t('locked confirmed member cannot confirm', updateDoc(C(ctx('lockedm'), 'carl'), confirm('lockedm')), false)
await t('anonymous cannot confirm', updateDoc(C(an, 'carl'), confirm('anon1')), false)
await t('confirmedBy must be the caller', updateDoc(C(ctx('old'), 'carl'), confirm('old2')), false)
await t('confirmedAt must be the server time', updateDoc(C(ctx('old'), 'carl'), { ...confirm('old'), confirmedAt: Timestamp.fromMillis(1) }), false)
await t('cannot change the name while confirming', updateDoc(C(ctx('old'), 'carl'), { ...confirm('old'), displayName: 'Hacked' }), false)
await t('confirm needs the confirmedBy fields', updateDoc(C(ctx('old'), 'carl'), { status: 'confirmed' }), false)
await t('grandfathered member (no claim doc) confirms a pending claim', updateDoc(C(ctx('old'), 'carl'), confirm('old')))
await t('confirmed claim is final for members (no second decision)', updateDoc(C(ctx('old2'), 'carl'), reject('old2')), false)
await t('a confirmed claimant (via claim) confirms others', (async () => { await declare(ctx('c3'), 'c3'); await updateDoc(C(ctx('carl'), 'c3'), confirm('carl')) })())
await t('confirmed claim (cora) can confirm too', declare(ctx('c4'), 'c4').then(() => updateDoc(C(ctx('cora'), 'c4'), confirm('cora'))))
await t('admin confirms a pending claim', declare(ctx('c5'), 'c5').then(() => updateDoc(C(ctx('adm'), 'c5'), confirm('adm'))))
await t('member rejects a pending claim', declare(ctx('c6'), 'c6').then(() => updateDoc(C(ctx('old'), 'c6'), reject('old'))))
await t('cannot confirm with a rejected-shaped doc', declare(ctx('c7'), 'c7').then(() => updateDoc(C(ctx('old'), 'c7'), { ...reject('old'), status: 'confirmed' })), false)
await t('member cannot revoke a confirmed claim', updateDoc(C(ctx('old'), 'cora'), reject('old')), false)
await t('admin revokes a confirmed claim', updateDoc(C(ctx('adm'), 'cora'), reject('adm')))
await t('claimed-but-rejected member can re-submit (pending)', setDoc(C(ctx('rex'), 'rex'), pending()))
await t('confirmed owner cannot downgrade the claim to pending by update', updateDoc(C(ctx('orphan'), 'orphan'), pending()), false)

// ---- reading
await t('claimant reads the own claim', getDoc(C(ctx('rex'), 'rex')))
await t('claimant cannot read others\' claims', getDoc(C(ctx('rex'), 'carl')), false)
await t('plain user cannot read claims', getDoc(C(ctx('plain'), 'carl')), false)
await t('plain user cannot list claims', getDocs(query(collection(ctx('plain'), 'memberClaims'), where('status', '==', 'pending'))), false)
await t('pending claimant cannot list claims', getDocs(query(collection(ctx('c2'), 'memberClaims'), where('status', '==', 'pending'))), false)
await t('anonymous cannot list claims', getDocs(query(collection(an, 'memberClaims'), where('status', '==', 'pending'))), false)
await t('grandfathered member lists open claims', getDocs(query(collection(ctx('old'), 'memberClaims'), where('status', '==', 'pending'))))
await t('admin lists open claims', getDocs(query(collection(ctx('adm2'), 'memberClaims'), where('status', '==', 'pending'))))
await t('grandfathered member reads a claim', getDoc(C(ctx('old2'), 'plain2')))
await t('unauthenticated cannot read claims', getDoc(C(env.unauthenticatedContext().firestore(), 'carl')), false)

// ---- withdrawing / flipping back
await t('flipping the flag false -> true on an orphan confirmed claim without re-claim is denied', updateDoc(U(ctx('orphan'), 'orphan'), { isClubMember: true }), false)
await t('withdraw: flag false + claim deleted in one batch', (async () => { const db = ctx('c2'); const b = writeBatch(db); b.update(U(db, 'c2'), { isClubMember: false }); b.delete(C(db, 'c2')); await b.commit() })())
await t('after withdrawing the flag can be switched off without claim', updateDoc(U(ctx('old'), 'old'), { isClubMember: false }))
await t('after withdrawing, declaring again needs a new pending claim', updateDoc(U(ctx('old'), 'old'), { isClubMember: true }), false)
await t('after withdrawing, declaring again with a pending claim works', declare(ctx('old'), 'old'))
await t('delete account: profile + claim removed in one batch', (async () => { const db = ctx('rex'); const b = writeBatch(db); b.delete(U(db, 'rex')); b.delete(C(db, 'rex')); await b.commit() })())
await t('admin may delete a claim (cleanup)', deleteDoc(C(ctx('adm'), 'c6')))
await t('member cannot delete somebody else\'s claim', deleteDoc(C(ctx('old2'), 'c5')), false)

// ---- admin member management is unchanged
await t('admin can still edit another user\'s club flag', updateDoc(U(ctx('adm'), 'plain'), { isClubMember: true }))
await t('admin still cannot write other fields', updateDoc(U(ctx('adm'), 'plain'), { evil: true }), false)
await t('admin reads the profile of a claimant (names stay private for others)', getDoc(U(ctx('adm'), 'carl')))
await t('confirmed member cannot read another users profile', getDoc(U(ctx('old2'), 'carl')), false)

console.log(`\n${pass} passed, ${fail} failed`)
await env.cleanup()
process.exit(fail ? 1 : 0)
