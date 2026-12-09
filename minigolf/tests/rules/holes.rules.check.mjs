// Rules tests for Bahn-Infos: holes/{n}, publicStats hole counters, Storage rules (holes/**).
// Run from minigolf/ (needs Java; @firebase/rules-unit-testing must be resolvable):
//   npx firebase-tools emulators:exec --only firestore,storage --config firebase.rules-test.json \
//     --project demo-minigolf "node tests/rules/holes.rules.check.mjs"
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing'
import { readFileSync } from 'node:fs'
import { doc, getDoc, getDocs, setDoc, deleteDoc, collection, serverTimestamp, Timestamp } from 'firebase/firestore'
import { ref, uploadBytes, getBytes, deleteObject } from 'firebase/storage'

const [fsHost, fsPort] = (process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:18091').split(':')
const [stHost, stPort] = (process.env.FIREBASE_STORAGE_EMULATOR_HOST || '127.0.0.1:19199').split(':')
const env = await initializeTestEnvironment({
  projectId: 'demo-minigolf',
  firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: fsHost, port: Number(fsPort) },
  storage: { rules: readFileSync('storage.rules', 'utf8'), host: stHost, port: Number(stPort) },
})
let pass = 0, fail = 0
const t = async (name, p, expectOk = true) => {
  try { await (expectOk ? assertSucceeds(p) : assertFails(p)); pass++; console.log('ok  ', name) }
  catch (e) { fail++; console.log('FAIL', name, String(e.message).slice(0, 140)) }
}
await env.withSecurityRulesDisabled(async (c) => {
  const d = c.firestore()
  await setDoc(doc(d, 'roles/adm'), { role: 'admin', grantedBy: 'console', grantedAt: Timestamp.now() })
  await setDoc(doc(d, 'roles/lead'), { role: 'turnierleiter', grantedBy: 'adm', grantedAt: Timestamp.now() })
  await setDoc(doc(d, 'holes/1'), { number: 1, title: 'Eins', tip: 'Tipp', updatedAt: Timestamp.now(), updatedBy: 'adm' })
  await setDoc(doc(d, 'holes/2'), { number: 2, tip: 'x', updatedAt: Timestamp.now(), updatedBy: 'adm' })
})
const adm = env.authenticatedContext('adm').firestore()
const lead = env.authenticatedContext('lead').firestore()
const mem = env.authenticatedContext('mem').firestore()
const anon = env.authenticatedContext('anon1', { firebase: { sign_in_provider: 'anonymous' } }).firestore()
const out = env.unauthenticatedContext().firestore()

const H = (n, over = {}) => ({ number: n, title: 'Brücke', tip: 'Mittig spielen', par: 3, difficulty: 2, photoUrl: 'https://example.com/a.webp', photoPath: 'holes/1/a.webp', updatedAt: serverTimestamp(), updatedBy: 'adm', ...over })

// ---- holes: read
await t('logged-out reads a hole', getDoc(doc(out, 'holes/1')))
await t('logged-out lists holes', getDocs(collection(out, 'holes')))
await t('anonymous (QR guest) lists holes', getDocs(collection(anon, 'holes')))
await t('member lists holes', getDocs(collection(mem, 'holes')))
// ---- holes: write
await t('admin writes a full hole', setDoc(doc(adm, 'holes/3'), H(3)))
await t('admin writes minimal hole (number, tip)', setDoc(doc(adm, 'holes/4'), { number: 4, tip: '', updatedAt: serverTimestamp(), updatedBy: 'adm' }))
await t('admin writes nulls for optional fields', setDoc(doc(adm, 'holes/5'), H(5, { par: null, difficulty: null, photoUrl: null, photoPath: null })))
await t('admin updates a hole', setDoc(doc(adm, 'holes/1'), H(1, { tip: 'Neu' })))
await t('admin deletes a hole', deleteDoc(doc(adm, 'holes/2')))
await t('turnierleiter cannot write', setDoc(doc(lead, 'holes/6'), H(6, { updatedBy: 'lead' })), false)
await t('member cannot write', setDoc(doc(mem, 'holes/6'), H(6, { updatedBy: 'mem' })), false)
await t('anonymous cannot write', setDoc(doc(anon, 'holes/6'), H(6, { updatedBy: 'anon1' })), false)
await t('logged-out cannot write', setDoc(doc(out, 'holes/6'), H(6)), false)
await t('member cannot delete', deleteDoc(doc(mem, 'holes/1')), false)
await t('turnierleiter cannot delete', deleteDoc(doc(lead, 'holes/1')), false)
await t('hole 19 rejected', setDoc(doc(adm, 'holes/19'), H(19)), false)
await t('hole 0 rejected', setDoc(doc(adm, 'holes/0'), H(0)), false)
await t('doc id must match number', setDoc(doc(adm, 'holes/7'), H(8)), false)
await t('unknown field rejected', setDoc(doc(adm, 'holes/7'), H(7, { evil: 1 })), false)
await t('tip > 500 rejected', setDoc(doc(adm, 'holes/7'), H(7, { tip: 'x'.repeat(501) })), false)
await t('tip = 500 ok', setDoc(doc(adm, 'holes/7'), H(7, { tip: 'x'.repeat(500) })))
await t('title > 60 rejected', setDoc(doc(adm, 'holes/8'), H(8, { title: 'x'.repeat(61) })), false)
await t('par 8 rejected', setDoc(doc(adm, 'holes/8'), H(8, { par: 8 })), false)
await t('par as string rejected', setDoc(doc(adm, 'holes/8'), H(8, { par: '3' })), false)
await t('difficulty 6 rejected', setDoc(doc(adm, 'holes/8'), H(8, { difficulty: 6 })), false)
await t('http photo URL rejected', setDoc(doc(adm, 'holes/8'), H(8, { photoUrl: 'http://example.com/a.jpg' })), false)
await t('javascript: photo URL rejected', setDoc(doc(adm, 'holes/8'), H(8, { photoUrl: 'javascript:alert(1)' })), false)
await t('updatedBy must be caller', setDoc(doc(adm, 'holes/8'), H(8, { updatedBy: 'someone' })), false)
await t('client timestamp rejected', setDoc(doc(adm, 'holes/8'), H(8, { updatedAt: Timestamp.fromDate(new Date('2020-01-01')) })), false)
await t('missing tip rejected', setDoc(doc(adm, 'holes/8'), (({ tip, ...r }) => r)(H(8))), false)

// ---- publicStats hole counters
const PS = (over = {}) => ({ displayName: 'Mem', rounds: 2, avg: 40, best: 38, holeAvg: Array(18).fill(2), aces: 1, updatedAt: serverTimestamp(), ...over })
const counters = { holeN: Array(18).fill(2), holeAces: Array(18).fill(0) }
await t('publicStats: legacy shape still accepted', setDoc(doc(mem, 'publicStats/mem'), PS()))
await t('publicStats: with holeN + holeAces', setDoc(doc(mem, 'publicStats/mem'), PS(counters)))
await t('publicStats: holeN without holeAces rejected', setDoc(doc(mem, 'publicStats/mem'), PS({ holeN: counters.holeN })), false)
await t('publicStats: holeAces without holeN rejected', setDoc(doc(mem, 'publicStats/mem'), PS({ holeAces: counters.holeAces })), false)
await t('publicStats: holeN wrong length rejected', setDoc(doc(mem, 'publicStats/mem'), PS({ holeN: [1, 2], holeAces: counters.holeAces })), false)
await t('publicStats: holeN not a list rejected', setDoc(doc(mem, 'publicStats/mem'), PS({ holeN: 'x', holeAces: counters.holeAces })), false)
await t('publicStats: other field still rejected', setDoc(doc(mem, 'publicStats/mem'), PS({ email: 'a@b.ch' })), false)
await t('publicStats: cannot write for someone else', setDoc(doc(mem, 'publicStats/other'), PS(counters)), false)
await t('publicStats: member reads', getDoc(doc(mem, 'publicStats/mem')))
await t('publicStats: logged-out cannot read', getDoc(doc(out, 'publicStats/mem')), false)

// ---- holeLines/{n}: line of the hole diagram saved for everybody (admin only)
const HL = (n, over = {}, line = {}) => ({
  number: n,
  line: { tee: { x: 40, y: 50 }, banks: [{ x: 200.5, y: 0 }], hole: { x: 750, y: 50 }, example: false, portal: { id: 't3', exit: 0, entry: { x: 826, y: 50 } }, banksAfter: [], ...line },
  updatedAt: serverTimestamp(), updatedBy: 'adm', ...over,
})
await t('holeLines: logged-out reads', getDoc(doc(out, 'holeLines/3')))
await t('holeLines: logged-out lists', getDocs(collection(out, 'holeLines')))
await t('holeLines: admin saves a line', setDoc(doc(adm, 'holeLines/3'), HL(3)))
await t('holeLines: admin saves a plain line (no portal)', setDoc(doc(adm, 'holeLines/1'), { ...HL(1), line: { tee: { x: -467, y: 6 }, banks: [{ x: 108.6, y: 100 }], example: false } }))
await t('holeLines: member cannot save', setDoc(doc(mem, 'holeLines/3'), HL(3, { updatedBy: 'mem' })), false)
await t('holeLines: turnierleiter cannot save', setDoc(doc(lead, 'holeLines/3'), HL(3, { updatedBy: 'lead' })), false)
await t('holeLines: anonymous cannot save', setDoc(doc(anon, 'holeLines/3'), HL(3, { updatedBy: 'anon1' })), false)
await t('holeLines: hole 19 rejected', setDoc(doc(adm, 'holeLines/19'), HL(19)), false)
await t('holeLines: wrong number rejected', setDoc(doc(adm, 'holeLines/4'), HL(3)), false)
await t('holeLines: foreign updatedBy rejected', setDoc(doc(adm, 'holeLines/3'), HL(3, { updatedBy: 'x' })), false)
await t('holeLines: extra field (name) rejected', setDoc(doc(adm, 'holeLines/3'), HL(3, { name: 'Justin' })), false)
await t('holeLines: extra line field rejected', setDoc(doc(adm, 'holeLines/3'), HL(3, {}, { note: 'x' })), false)
await t('holeLines: 7 banks rejected', setDoc(doc(adm, 'holeLines/3'), HL(3, {}, { banks: Array.from({ length: 7 }, () => ({ x: 1, y: 1 })) })), false)
await t('holeLines: bad point rejected', setDoc(doc(adm, 'holeLines/3'), HL(3, {}, { tee: { x: 'a', y: 1 } })), false)
await t('holeLines: huge coordinate rejected', setDoc(doc(adm, 'holeLines/3'), HL(3, {}, { banks: [{ x: 1e6, y: 1 }] })), false)
await t('holeLines: bad portal rejected', setDoc(doc(adm, 'holeLines/3'), HL(3, {}, { portal: { id: 't3', exit: 'x' } })), false)
await t('holeLines: admin saves line.speed 1', setDoc(doc(adm, 'holeLines/5'), HL(5, {}, { speed: 1 })))
await t('holeLines: admin saves line.speed 10', setDoc(doc(adm, 'holeLines/6'), HL(6, {}, { speed: 10 })))
await t('holeLines: speed 0 rejected', setDoc(doc(adm, 'holeLines/7'), HL(7, {}, { speed: 0 })), false)
await t('holeLines: speed 11 rejected', setDoc(doc(adm, 'holeLines/8'), HL(8, {}, { speed: 11 })), false)
await t('holeLines: speed 5.5 rejected', setDoc(doc(adm, 'holeLines/9'), HL(9, {}, { speed: 5.5 })), false)
await t('holeLines: speed string rejected', setDoc(doc(adm, 'holeLines/10'), HL(10, {}, { speed: '5' })), false)
await t('holeLines: member cannot save speed', setDoc(doc(mem, 'holeLines/11'), HL(11, { updatedBy: 'mem' }, { speed: 5 })), false)
await t('holeLines: member cannot delete', deleteDoc(doc(mem, 'holeLines/3')), false)
await t('holeLines: admin deletes (reset to default)', deleteDoc(doc(adm, 'holeLines/3')))

// ---- Storage
const png = new Uint8Array([1, 2, 3, 4])
const big = new Uint8Array(1500 * 1024 + 10)
const st = (uid, extra) => (uid ? env.authenticatedContext(uid, extra).storage() : env.unauthenticatedContext().storage())
await env.withSecurityRulesDisabled(async (c) => { await uploadBytes(ref(c.storage(), 'holes/1/existing.webp'), png, { contentType: 'image/webp' }) })
await t('storage: logged-out reads photo', getBytes(ref(st(null), 'holes/1/existing.webp')))
await t('storage: admin uploads webp', uploadBytes(ref(st('adm'), 'holes/2/a.webp'), png, { contentType: 'image/webp' }))
await t('storage: admin uploads jpeg', uploadBytes(ref(st('adm'), 'holes/18/a.jpg'), png, { contentType: 'image/jpeg' }))
await t('storage: admin deletes photo', deleteObject(ref(st('adm'), 'holes/2/a.webp')))
await t('storage: turnierleiter cannot upload', uploadBytes(ref(st('lead'), 'holes/2/b.webp'), png, { contentType: 'image/webp' }), false)
await t('storage: member cannot upload', uploadBytes(ref(st('mem'), 'holes/2/b.webp'), png, { contentType: 'image/webp' }), false)
await t('storage: logged-out cannot upload', uploadBytes(ref(st(null), 'holes/2/b.webp'), png, { contentType: 'image/webp' }), false)
await t('storage: anonymous cannot upload', uploadBytes(ref(st('anon1', { firebase: { sign_in_provider: 'anonymous' } }), 'holes/2/b.webp'), png, { contentType: 'image/webp' }), false)
await t('storage: member cannot delete', deleteObject(ref(st('mem'), 'holes/1/existing.webp')), false)
await t('storage: admin cannot upload non-image', uploadBytes(ref(st('adm'), 'holes/2/x.pdf'), png, { contentType: 'application/pdf' }), false)
await t('storage: admin cannot upload svg', uploadBytes(ref(st('adm'), 'holes/2/x.svg'), png, { contentType: 'image/svg+xml' }), false)
await t('storage: admin cannot upload > 1.5 MB', uploadBytes(ref(st('adm'), 'holes/2/big.webp'), big, { contentType: 'image/webp' }), false)
await t('storage: admin cannot upload to hole 19', uploadBytes(ref(st('adm'), 'holes/19/a.webp'), png, { contentType: 'image/webp' }), false)
await t('storage: admin cannot upload outside holes/', uploadBytes(ref(st('adm'), 'other/a.webp'), png, { contentType: 'image/webp' }), false)
await t('storage: nobody reads outside holes/', getBytes(ref(st('adm'), 'other/a.webp')), false)

console.log(`\n${pass} passed, ${fail} failed`)
await env.cleanup()
process.exit(fail ? 1 : 0)
