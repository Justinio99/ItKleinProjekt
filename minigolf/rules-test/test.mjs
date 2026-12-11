import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing'
import { doc, setDoc, getDoc, updateDoc, deleteDoc, deleteField, serverTimestamp, Timestamp, getDocs, collection } from 'firebase/firestore'
import fs from 'node:fs'

const env = await initializeTestEnvironment({
  projectId: 'demo-minigolf',
  firestore: { rules: fs.readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8'), host: (process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:18080').split(':')[0], port: Number((process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:18080').split(':')[1]) },
})
let pass = 0, fail = 0
async function t(name, p) { try { await p; pass++; console.log('ok  ', name) } catch (e) { fail++; console.log('FAIL', name, String(e.message).slice(0, 120)) } }

const host = env.authenticatedContext('hostA').firestore()
const guest = env.authenticatedContext('guestB').firestore()
const other = env.authenticatedContext('guestC').firestore()
const anon = env.unauthenticatedContext().firestore()
const CODE = 'ABCD2345'
const base = () => ({
  hostUid: 'hostA', status: 'open', createdAt: serverTimestamp(),
  expiresAt: Timestamp.fromMillis(Date.now() + 24 * 3600e3),
  players: { p1: { name: 'Anna' }, p2: { name: 'Ben' } }, nextPlayerId: 3, scores: {}, members: { hostA: true }, v: 1,
})
const ref = (db, c = CODE) => doc(db, 'liveGames', c)

await t('anon (no auth) cannot create', assertFails(setDoc(ref(anon), base())))
await t('host creates', assertSucceeds(setDoc(ref(host), base())))
await t('host cannot create with foreign hostUid', assertFails(setDoc(ref(host, 'EFGH2345'), { ...base(), hostUid: 'x' })))
await t('bad code format rejected', assertFails(setDoc(ref(host, 'abc'), base())))
await t('expiry >25h rejected', assertFails(setDoc(ref(host, 'JKMN2345'), { ...base(), expiresAt: Timestamp.fromMillis(Date.now() + 48 * 3600e3) })))
await t('extra field rejected', assertFails(setDoc(ref(host, 'PQRS2345'), { ...base(), evil: 1 })))
await t('guest can get', assertSucceeds(getDoc(ref(guest))))
await t('unauth cannot get', assertFails(getDoc(ref(anon))))
await t('nobody can list', assertFails(getDocs(collection(guest, 'liveGames'))))
await t('non-member cannot score', assertFails(updateDoc(ref(guest), 'scores.p1h1', 3)))
await t('guest joins as self', assertSucceeds(updateDoc(ref(guest), 'members.guestB', true)))
await t('guest cannot add someone else', assertFails(updateDoc(ref(other), 'members.someoneElse', true)))
await t('guest cannot join + score in one write', assertFails(updateDoc(ref(other), 'members.guestC', true, 'scores.p1h1', 2)))
await t('member scores', assertSucceeds(updateDoc(ref(guest), 'scores.p1h1', 3)))
await t('host scores same game', assertSucceeds(updateDoc(ref(host), 'scores.p2h1', 4)))
await t('concurrent cells', assertSucceeds(Promise.all([updateDoc(ref(guest), 'scores.p1h2', 2), updateDoc(ref(host), 'scores.p1h3', 5)])))
await t('member clears a cell', assertSucceeds(updateDoc(ref(guest), 'scores.p1h1', deleteField())))
await t('score 0 rejected', assertFails(updateDoc(ref(guest), 'scores.p1h4', 0)))
await t('score 8 rejected', assertFails(updateDoc(ref(guest), 'scores.p1h4', 8)))
await t('score string rejected', assertFails(updateDoc(ref(guest), 'scores.p1h4', '3')))
await t('member cannot add player', assertFails(updateDoc(ref(guest), 'players.p3', { name: 'X' })))
await t('member cannot finish', assertFails(updateDoc(ref(guest), 'status', 'finished')))
await t('member cannot change host', assertFails(updateDoc(ref(guest), 'hostUid', 'guestB')))
await t('host adds player', assertSucceeds(updateDoc(ref(host), 'players.p3', { name: 'Cleo' }, 'nextPlayerId', 4)))
await t('host removes player+scores', assertSucceeds(updateDoc(ref(host), 'players.p3', deleteField(), 'scores.p3h1', deleteField())))
await t('host cannot change expiresAt', assertFails(updateDoc(ref(host), 'expiresAt', Timestamp.fromMillis(Date.now() + 99 * 3600e3))))
await t('host cannot change hostUid', assertFails(updateDoc(ref(host), 'hostUid', 'guestB')))
await t('host kicks member', assertSucceeds(updateDoc(ref(host), 'members.guestB', deleteField())))
await t('kicked member cannot score', assertFails(updateDoc(ref(guest), 'scores.p1h5', 2)))
await t('guest rejoins', assertSucceeds(updateDoc(ref(guest), 'members.guestB', true)))
await t('host finishes', assertSucceeds(updateDoc(ref(host), 'status', 'finished', 'finishedAt', serverTimestamp())))
await t('after finish: member cannot score', assertFails(updateDoc(ref(guest), 'scores.p1h6', 2)))
await t('after finish: host cannot score', assertFails(updateDoc(ref(host), 'scores.p1h6', 2)))
await t('after finish: cannot join', assertFails(updateDoc(ref(other), 'members.guestC', true)))
await t('after finish: still readable', assertSucceeds(getDoc(ref(guest))))
await t('host reopens', assertSucceeds(updateDoc(ref(host), 'status', 'open', 'finishedAt', deleteField())))
await t('non-host cannot delete', assertFails(deleteDoc(ref(guest))))
// expired doc
await env.withSecurityRulesDisabled(async (ctx) => {
  await setDoc(doc(ctx.firestore(), 'liveGames', 'XXXX2222'), { ...base(), createdAt: Timestamp.now(), expiresAt: Timestamp.fromMillis(Date.now() - 1000), members: { hostA: true, guestB: true } })
})
await t('expired: get denied', assertFails(getDoc(ref(guest, 'XXXX2222'))))
await t('expired: score denied', assertFails(updateDoc(ref(guest, 'XXXX2222'), 'scores.p1h1', 2)))
await t('expired: host score denied', assertFails(updateDoc(ref(host, 'XXXX2222'), 'scores.p1h1', 2)))
await t('expired: host can delete (cleanup)', assertSucceeds(deleteDoc(ref(host, 'XXXX2222'))))
await t('host deletes game', assertSucceeds(deleteDoc(ref(host))))
// existing paths
const u1 = env.authenticatedContext('u1').firestore(), u2 = env.authenticatedContext('u2').firestore()
await t('user own doc', assertSucceeds(setDoc(doc(u1, 'users', 'u1'), { firstname: 'a' })))
await t('user foreign doc denied', assertFails(getDoc(doc(u2, 'users', 'u1'))))
await t('playedGames own', assertSucceeds(setDoc(doc(u1, 'playedGames', 'u1', 'u1', 'g1'), { caclHits: 30, userId: 'u1' })))
await t('playedGames foreign denied', assertFails(getDoc(doc(u2, 'playedGames', 'u1', 'u1', 'g1'))))
console.log(`\n${pass} passed, ${fail} failed`)
await env.cleanup()
process.exit(fail ? 1 : 0)
