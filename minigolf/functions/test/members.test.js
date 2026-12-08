// Integration tests: real Functions + Auth + Firestore emulators (run via `npm test`, see package.json).
import { after, before, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { FieldValue, getFirestore } from 'firebase-admin/firestore'

const cfg = JSON.parse(readFileSync(new URL('../../firebase.emulators.json', import.meta.url), 'utf8')).emulators
const PROJECT = 'demo-minigolf'
const AUTH_URL = `http://127.0.0.1:${cfg.auth.port}`
const FN = (name) => `http://127.0.0.1:${cfg.functions.port}/${PROJECT}/europe-west6/${name}`

process.env.FIRESTORE_EMULATOR_HOST ||= `127.0.0.1:${cfg.firestore.port}`
process.env.FIREBASE_AUTH_EMULATOR_HOST ||= `127.0.0.1:${cfg.auth.port}`
initializeApp({ projectId: PROJECT })
const db = getFirestore()
const adminAuth = getAuth()
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function until(fn, ms = 15000) {
  const end = Date.now() + ms
  for (;;) {
    const v = await fn()
    if (v) return v
    if (Date.now() > end) throw new Error('timeout waiting for condition')
    await sleep(250)
  }
}

const PW = 'Emu-test-' + Math.random().toString(16).slice(2, 10) // emulator only
async function signUp(email, anonymous = false) {
  const r = await fetch(`${AUTH_URL}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=k`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(anonymous ? { returnSecureToken: true } : { email, password: PW, returnSecureToken: true }),
  })
  const j = await r.json()
  return { uid: j.localId, token: j.idToken }
}
async function signIn(email) {
  const r = await fetch(`${AUTH_URL}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=k`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: PW, returnSecureToken: true }),
  })
  return r.json()
}
async function call(name, data, token) {
  const r = await fetch(FN(name), {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ data }),
  })
  const j = await r.json()
  return { http: r.status, result: j.result, error: j.error }
}
const exists = async (path) => (await db.doc(path).get()).exists
const hasUser = (uid) => adminAuth.getUser(uid).then(() => true, () => false)

const T = new Date()
const hits = Array(18).fill(2)

async function seedMember(m, { withAuth = true } = {}) {
  await db.doc(`users/${m.uid}`).set({ firstname: 'Mia', lastname: 'Muster', email: m.email, isClubMember: true, clubOptIn: true })
  await db.doc(`roles/${m.uid}`).set({ role: 'turnierleiter', grantedBy: 'console', grantedAt: T })
  await db.doc(`publicStats/${m.uid}`).set({ displayName: 'Mia', rounds: 2, holeAvg: hits, aces: 0, updatedAt: T })
  await db.doc(`playedGames/${m.uid}`).set({ x: 1 })
  await db.doc(`playedGames/${m.uid}/${m.uid}/g1`).set({ caclHits: 40 })
  await db.doc(`playedGames/${m.uid}/${m.uid}/g2`).set({ caclHits: 41 })
  await db.doc(`locks/${m.uid}`).set({ reason: 'x', lockedAt: T, lockedBy: 'a' })
  for (const t of ['t1', 't2']) {
    await db.doc(`tournaments/${t}`).set({ name: t, status: 'offen' })
    await db.doc(`tournaments/${t}/participants/${m.uid}`).set({ uid: m.uid, displayName: 'Mia', joinedAt: T })
    await db.doc(`tournaments/${t}/participants/other`).set({ uid: 'other', displayName: 'Otto', joinedAt: T })
    await db.doc(`tournaments/${t}/entries/${m.uid}_a`).set({ uid: m.uid, displayName: 'Mia', hits, total: 36, status: 'confirmed', markerUid: 'other', markerName: 'Otto' })
    await db.doc(`tournaments/${t}/entries/other_a`).set({ uid: 'other', displayName: 'Otto', hits, total: 36, status: 'confirmed', markerUid: m.uid, markerName: 'Mia Muster' })
    await db.doc(`tournaments/${t}/entries/other_b`).set({ uid: 'other', displayName: 'Otto', hits, total: 36, status: 'confirmed', markerUid: 'third', markerName: 'Thea' })
  }
  await db.doc(`liveGames/ABCD2345`).set({ hostUid: m.uid, status: 'open' })
  await db.doc(`liveGames/EFGH6789`).set({ hostUid: 'someoneelse', status: 'open' })
  if (!withAuth) return
}

let admin, admin2, lead, member, plain, anon

before(async () => {
  admin = { email: 'admin@example.test', ...(await signUp('admin@example.test')) }
  admin2 = { email: 'admin2@example.test', ...(await signUp('admin2@example.test')) }
  lead = { email: 'lead@example.test', ...(await signUp('lead@example.test')) }
  plain = { email: 'plain@example.test', ...(await signUp('plain@example.test')) }
  member = { email: 'mia@example.test', ...(await signUp('mia@example.test')) }
  anon = await signUp(null, true)
  await db.doc(`roles/${admin.uid}`).set({ role: 'admin' })
  await db.doc(`roles/${admin2.uid}`).set({ role: 'admin' })
  await db.doc(`roles/${lead.uid}`).set({ role: 'turnierleiter' })
})
after(() => process.exit(process.exitCode || 0)) // the Admin SDK keeps handles open

describe('deleteMember – authorisation', () => {
  before(() => seedMember(member))

  it('rejects calls without login (unauthenticated)', async () => {
    const r = await call('deleteMember', { uid: member.uid })
    assert.equal(r.error?.status, 'UNAUTHENTICATED')
  })
  it('rejects anonymous users', async () => {
    const r = await call('deleteMember', { uid: member.uid }, anon.token)
    assert.equal(r.error?.status, 'PERMISSION_DENIED')
  })
  it('rejects plain members', async () => {
    const r = await call('deleteMember', { uid: member.uid }, plain.token)
    assert.equal(r.error?.status, 'PERMISSION_DENIED')
  })
  it('rejects Turnierleiter', async () => {
    const r = await call('deleteMember', { uid: member.uid }, lead.token)
    assert.equal(r.error?.status, 'PERMISSION_DENIED')
  })
  it('rejects an admin deleting themselves', async () => {
    const r = await call('deleteMember', { uid: admin.uid }, admin.token)
    assert.equal(r.error?.status, 'FAILED_PRECONDITION')
    assert.match(r.error.message, /nicht selbst/)
    assert.ok(await hasUser(admin.uid))
    assert.ok(await exists(`roles/${admin.uid}`))
  })
  it('rejects deleting another admin', async () => {
    const r = await call('deleteMember', { uid: admin2.uid }, admin.token)
    assert.equal(r.error?.status, 'FAILED_PRECONDITION')
    assert.match(r.error.message, /Admins/)
    assert.ok(await hasUser(admin2.uid))
  })
  it('rejects invalid uids', async () => {
    for (const bad of [undefined, '', 'a/b', '../x', 42, 'x'.repeat(200)]) {
      const r = await call('deleteMember', { uid: bad }, admin.token)
      assert.equal(r.error?.status, 'INVALID_ARGUMENT', String(bad))
    }
  })
  it('left the member untouched after all rejected calls, and wrote no audit entries', async () => {
    assert.ok(await hasUser(member.uid))
    assert.ok(await exists(`users/${member.uid}`))
    assert.ok(await exists(`playedGames/${member.uid}/${member.uid}/g1`))
    const log = await db.collection('auditLog').where('targetUid', '==', member.uid).get()
    assert.equal(log.size, 0)
  })
})

describe('deleteMember – cleanup, audit, idempotency', () => {
  let first
  it('deletes the member completely', async () => {
    first = await call('deleteMember', { uid: member.uid }, admin.token)
    assert.equal(first.error, undefined, JSON.stringify(first.error))
    assert.equal(first.result.ok, true)
    assert.equal(first.result.authUserDeleted, true)
    assert.equal(first.result.games, 2)
    assert.equal(first.result.participants, 2)
    assert.equal(first.result.entries, 2)
    assert.equal(first.result.markerAnonymised, 2)
    assert.equal(first.result.liveGames, 1)
  })
  it('removed Auth user and every document of the member', async () => {
    assert.equal(await hasUser(member.uid), false)
    for (const p of [`users/${member.uid}`, `roles/${member.uid}`, `locks/${member.uid}`, `publicStats/${member.uid}`, `playedGames/${member.uid}`,
      `playedGames/${member.uid}/${member.uid}/g1`, `playedGames/${member.uid}/${member.uid}/g2`,
      `tournaments/t1/participants/${member.uid}`, `tournaments/t2/participants/${member.uid}`,
      `tournaments/t1/entries/${member.uid}_a`, `tournaments/t2/entries/${member.uid}_a`, 'liveGames/ABCD2345']) {
      assert.equal(await exists(p), false, p)
    }
  })
  it('keeps other people’s data, anonymising only the marker name', async () => {
    assert.ok(await exists('tournaments/t1/participants/other'))
    assert.ok(await exists('tournaments/t1/entries/other_b'))
    assert.ok(await exists('liveGames/EFGH6789'))
    assert.ok(await hasUser(admin.uid))
    const a = (await db.doc('tournaments/t1/entries/other_a').get()).data()
    assert.equal(a.markerName, 'Gelöschtes Mitglied')
    assert.equal(a.markerUid, member.uid)
    assert.equal((await db.doc('tournaments/t1/entries/other_b').get()).data().markerName, 'Thea')
  })
  it('wrote one audit entry without names or e-mails', async () => {
    await sleep(1500) // let the Auth onDelete trigger run: it must not add or change entries
    const log = await db.collection('auditLog').where('targetUid', '==', member.uid).get()
    assert.equal(log.size, 1)
    const d = log.docs[0].data()
    assert.equal(d.action, 'delete_member')
    assert.equal(d.by, admin.uid)
    assert.equal(d.status, 'done')
    assert.ok(d.at)
    const json = JSON.stringify(d)
    for (const pii of ['Mia', 'Muster', 'example.test', 'Otto']) assert.ok(!json.includes(pii), pii)
    assert.deepEqual(Object.keys(d).sort(), ['action', 'at', 'authUserDeleted', 'by', 'entries', 'games', 'liveGames', 'markerAnonymised', 'participants', 'status', 'targetUid'])
  })
  it('is idempotent: a second call succeeds and finds nothing', async () => {
    const r = await call('deleteMember', { uid: member.uid }, admin.token)
    assert.equal(r.error, undefined, JSON.stringify(r.error))
    assert.equal(r.result.ok, true)
    assert.equal(r.result.authUserDeleted, false)
    assert.equal(r.result.games, 0)
    assert.equal(r.result.entries, 0)
    assert.equal(r.result.markerAnonymised, 0)
  })
  it('completes after a partial failure (Auth user gone, data still there)', async () => {
    const half = { email: 'half@example.test', ...(await signUp('half@example.test')) }
    await seedMember(half)
    await adminAuth.deleteUser(half.uid) // as if the first run died right after this step...
    // ...the onDelete trigger may or may not have run yet; seed again to be independent of it
    await sleep(2500)
    await seedMember(half)
    const r = await call('deleteMember', { uid: half.uid }, admin.token)
    assert.equal(r.error, undefined, JSON.stringify(r.error))
    assert.equal(r.result.authUserDeleted, false)
    assert.equal(r.result.participants, 2)
    assert.equal(await exists(`users/${half.uid}`), false)
    assert.equal(await exists(`tournaments/t1/entries/${half.uid}_a`), false)
    assert.equal(await exists(`playedGames/${half.uid}/${half.uid}/g1`), false)
  })
  it('a lock left behind by an interrupted run does not block a retry', async () => {
    const m = { email: 'locked-retry@example.test', ...(await signUp('locked-retry@example.test')) }
    await seedMember(m)
    await db.doc(`locks/${m.uid}`).set({ reason: 'Löschung läuft', lockedAt: T, lockedBy: admin.uid, authDisabled: true })
    await adminAuth.updateUser(m.uid, { disabled: true })
    const r = await call('deleteMember', { uid: m.uid }, admin.token)
    assert.equal(r.result?.ok, true, JSON.stringify(r.error))
    assert.equal(await hasUser(m.uid), false)
  })
})

describe('Auth onDelete trigger (self-deletion)', () => {
  it('cleans up what the client cannot: role, tournament entries, participants, marker names', async () => {
    const self = { email: 'self@example.test', ...(await signUp('self@example.test')) }
    await seedMember(self)
    // the app's own deleteAccount() already removed these three before deleting the Auth user
    await db.doc(`users/${self.uid}`).delete()
    await db.doc(`publicStats/${self.uid}`).delete()
    await adminAuth.deleteUser(self.uid) // what the client's deleteUser() does
    await until(async () => !(await exists(`tournaments/t1/entries/${self.uid}_a`)) && !(await exists(`roles/${self.uid}`)))
    assert.equal(await exists(`tournaments/t2/participants/${self.uid}`), false)
    assert.equal(await exists(`playedGames/${self.uid}/${self.uid}/g1`), false)
    assert.equal(await exists('liveGames/ABCD2345'), false)
    await until(async () => (await db.doc('tournaments/t1/entries/other_a').get()).data().markerName === 'Gelöschtes Mitglied')
    assert.ok(await exists('tournaments/t1/entries/other_b'))
    const log = await db.collection('auditLog').where('targetUid', '==', self.uid).get()
    assert.equal(log.size, 0) // nothing about self-deletions is logged
  })
})

describe('setMemberDisabled', () => {
  let target
  before(async () => {
    target = { email: 'target@example.test', ...(await signUp('target@example.test')) }
    await db.doc(`users/${target.uid}`).set({ firstname: 'T', lastname: 'T' })
  })

  it('is admin only', async () => {
    for (const [who, tok] of [['no login', undefined], ['anonymous', anon.token], ['member', plain.token], ['turnierleiter', lead.token]]) {
      const r = await call('setMemberDisabled', { uid: target.uid, disabled: true }, tok)
      assert.ok(['UNAUTHENTICATED', 'PERMISSION_DENIED'].includes(r.error?.status), who)
    }
    assert.equal((await adminAuth.getUser(target.uid)).disabled, false)
    assert.equal(await exists(`locks/${target.uid}`), false)
  })
  it('refuses self, other admins and bad input', async () => {
    assert.equal((await call('setMemberDisabled', { uid: admin.uid, disabled: true }, admin.token)).error?.status, 'FAILED_PRECONDITION')
    assert.equal((await call('setMemberDisabled', { uid: admin2.uid, disabled: true }, admin.token)).error?.status, 'FAILED_PRECONDITION')
    assert.equal((await call('setMemberDisabled', { uid: target.uid, disabled: 'yes' }, admin.token)).error?.status, 'INVALID_ARGUMENT')
    assert.equal((await call('setMemberDisabled', { uid: 'a/b', disabled: true }, admin.token)).error?.status, 'INVALID_ARGUMENT')
    assert.equal((await adminAuth.getUser(admin.uid)).disabled, false)
    assert.equal((await adminAuth.getUser(admin2.uid)).disabled, false)
  })
  it('lock: writes the lock doc, disables the Auth account (login impossible), audits', async () => {
    const r = await call('setMemberDisabled', { uid: target.uid, disabled: true, reason: '  Regelverstoss  ' }, admin.token)
    assert.equal(r.error, undefined, JSON.stringify(r.error))
    assert.deepEqual(r.result, { ok: true, disabled: true, authDisabled: true })
    const lock = (await db.doc(`locks/${target.uid}`).get()).data()
    assert.equal(lock.reason, 'Regelverstoss')
    assert.equal(lock.lockedBy, admin.uid)
    assert.equal(lock.authDisabled, true)
    assert.ok(lock.lockedAt)
    assert.equal((await adminAuth.getUser(target.uid)).disabled, true)
    const login = await signIn(target.email)
    assert.equal(login.error?.message, 'USER_DISABLED')
    const log = await db.collection('auditLog').where('targetUid', '==', target.uid).where('action', '==', 'lock_member').get()
    assert.equal(log.size, 1)
    assert.equal(log.docs[0].data().by, admin.uid)
    assert.ok(!JSON.stringify(log.docs[0].data()).includes('Regelverstoss')) // the reason stays in the lock doc only
  })
  it('lock is idempotent and clips the reason to 200 characters', async () => {
    const r = await call('setMemberDisabled', { uid: target.uid, disabled: true, reason: 'x'.repeat(300) }, admin.token)
    assert.equal(r.result?.ok, true)
    assert.equal((await db.doc(`locks/${target.uid}`).get()).data().reason.length, 200)
  })
  it('unlock: enables the Auth account again and removes the lock doc', async () => {
    const r = await call('setMemberDisabled', { uid: target.uid, disabled: false }, admin.token)
    assert.equal(r.error, undefined, JSON.stringify(r.error))
    assert.deepEqual(r.result, { ok: true, disabled: false, authDisabled: false })
    assert.equal(await exists(`locks/${target.uid}`), false)
    assert.equal((await adminAuth.getUser(target.uid)).disabled, false)
    const login = await signIn(target.email)
    assert.ok(login.idToken)
    const again = await call('setMemberDisabled', { uid: target.uid, disabled: false }, admin.token)
    assert.equal(again.result?.ok, true) // unlocking an unlocked member is fine
  })
  it('lock works for a member without an Auth account (lock doc only)', async () => {
    const r = await call('setMemberDisabled', { uid: 'orphan-uid-1', disabled: true, reason: 'x' }, admin.token)
    assert.deepEqual(r.result, { ok: true, disabled: true, authDisabled: false })
    assert.ok(await exists('locks/orphan-uid-1'))
    await db.doc('locks/orphan-uid-1').delete()
  })
})

describe('last admin – cleanup trigger safety net', () => {
  const roleOf = async (uid) => { const d = await db.doc(`roles/${uid}`).get(); return d.exists ? d.data().role : null }
  const auditFor = async (uid) => (await db.collection('auditLog').where('targetUid', '==', uid).get()).docs.map((d) => d.data())

  it('an admin who is not the last one: role removed, no warning entry', async () => {
    await db.doc(`roles/${admin2.uid}`).set({ role: 'admin' })
    await db.doc(`roles/${admin.uid}`).set({ role: 'admin' })
    await adminAuth.deleteUser(admin2.uid)
    await until(async () => (await roleOf(admin2.uid)) === null)
    assert.equal(await roleOf(admin.uid), 'admin')
    assert.equal((await auditFor(admin2.uid)).filter((a) => a.action === 'last_admin_self_deleted').length, 0)
  })
  it('the LAST admin deleting themselves: role doc is kept and an audit entry is written', async () => {
    await adminAuth.deleteUser(admin.uid)
    await until(async () => (await auditFor(admin.uid)).some((a) => a.action === 'last_admin_self_deleted'))
    assert.equal(await roleOf(admin.uid), 'admin')
    const e = (await auditFor(admin.uid)).find((a) => a.action === 'last_admin_self_deleted')
    assert.equal(e.status, 'role_kept')
    assert.ok(!JSON.stringify(e).includes('example.test'))
    // trigger retry / repeated run keeps it
    const { purgeUserData } = await import('../lib/members.js')
    const c = await purgeUserData(db, admin.uid)
    assert.equal(c.keptLastAdminRole, 1)
    assert.equal(await roleOf(admin.uid), 'admin')
  })
  it('a normal member who deletes themselves is cleaned up as before', async () => {
    const m = { email: 'norm@example.test', ...(await signUp('norm@example.test')) }
    await seedMember(m)
    await db.doc(`roles/${m.uid}`).delete()
    await adminAuth.deleteUser(m.uid)
    await until(async () => !(await exists(`tournaments/t1/entries/${m.uid}_a`)) && !(await exists(`users/${m.uid}`)))
    assert.equal(await roleOf(m.uid), null)
  })
})

describe('audit log', () => {
  it('has a Firestore timestamp on every entry', async () => {
    const all = await db.collection('auditLog').get()
    assert.ok(all.size >= 3)
    for (const d of all.docs) assert.ok(d.data().at?.toDate, d.id)
    void FieldValue
  })
})
