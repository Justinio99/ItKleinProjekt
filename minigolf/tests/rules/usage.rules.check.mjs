// Rules tests for the anonymous usage statistics: usageStats/{YYYY-MM-DD}.
// Run from minigolf/ (needs Java; @firebase/rules-unit-testing must be resolvable):
//   npx firebase-tools emulators:exec --only firestore --config <config with a free firestore port> \
//     --project demo-minigolf "node tests/rules/usage.rules.check.mjs"
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing'
import { readFileSync } from 'node:fs'
import { doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, deleteField, collection, increment, Timestamp } from 'firebase/firestore'
import { ONBOARDING_EVENTS, PWA_MODES, THRESHOLD_KEYS, USAGE_FEATURES, USAGE_VIEWS } from '../../src/lib/usageCore.js'

const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080').split(':')
const env = await initializeTestEnvironment({
  projectId: 'demo-minigolf',
  firestore: { rules: readFileSync('firestore.rules', 'utf8'), host, port: Number(port) },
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
})
const out = env.unauthenticatedContext().firestore()
const mem = env.authenticatedContext('mem').firestore()
const anon = env.authenticatedContext('anon1', { firebase: { sign_in_provider: 'anonymous' } }).firestore()
const adm = env.authenticatedContext('adm').firestore()
const lead = env.authenticatedContext('lead').firestore()

const dayStr = (offsetDays) => new Date(Date.now() + offsetDays * 86400000).toISOString().slice(0, 10)
const today = dayStr(0)
const ref = (db, day = today) => doc(db, 'usageStats', day)
const inc = (n = 1) => increment(n)

// ---- write: who / what
const F = (day = today) => `${day}_f`
const V = (day = today) => `${day}_v`
await t('logged-out visitor creates today (merge increments)', setDoc(ref(out), { sessions: { gast: inc() }, pwa: { browser: inc() } }, { merge: true }))
await t('logged-out visitor adds again (update path)', setDoc(ref(out), { sessions: { gast: inc(2) }, rounds: { gast: inc() } }, { merge: true }))
await t('anonymous (QR) user writes', setDoc(ref(anon), { sessions: { gast: inc() } }, { merge: true }))
await t('logged-in member writes', setDoc(ref(mem), { sessions: { mitglied: inc() }, rounds: { mitglied: inc() }, actions: { mitglied: inc(3) } }, { merge: true }))
await t('durations thresholds', setDoc(ref(out), { durations: { gast: Object.fromEntries(THRESHOLD_KEYS.map((k) => [k, inc()])) } }, { merge: true }))
await t('updateDoc with dotted paths', updateDoc(ref(out), { 'sessions.mitglied': inc(), 'durations.mitglied.ge1m': inc() }))
await t('onboarding counters', setDoc(ref(out), { onboarding: { open: { gast: inc() }, skip: { gast: inc() }, complete: { mitglied: inc() }, try: { gast: inc() } } }, { merge: true }))
await t('unknown onboarding event is rejected', setDoc(ref(out), { onboarding: { slide3: { gast: inc() } } }, { merge: true }), false)
await t('onboarding string value is rejected', setDoc(ref(out), { onboarding: { open: { gast: 'x' } } }, { merge: true }), false)
await t('feature doc (_f)', setDoc(ref(out, F()), { practice: { gast: inc() }, hole_info: { mitglied: inc() } }, { merge: true }))
await t('feature doc dotted update', updateDoc(ref(out, F()), { 'practice.mitglied': inc() }))
await t('view doc (_v)', setDoc(ref(out, V()), { bahnen: { gast: inc() }, start: { mitglied: inc() } }, { merge: true }))
await t('view doc with hyphenated route name', setDoc(ref(out, V()), { 'turnier-live': { gast: inc() } }, { merge: true }))
await t('yesterday is accepted', setDoc(ref(out, dayStr(-1)), { sessions: { gast: inc() } }, { merge: true }))
await t('tomorrow is accepted (timezone skew)', setDoc(ref(out, dayStr(1)), { sessions: { gast: inc() } }, { merge: true }))
const allFeatures = Object.fromEntries(USAGE_FEATURES.map((k) => [k, { mitglied: inc(), gast: inc() }]))
const allViews = Object.fromEntries(USAGE_VIEWS.map((k) => [k, { mitglied: inc(), gast: inc() }]))
const allCore = {
  pwa: Object.fromEntries(PWA_MODES.map((k) => [k, inc()])),
  onboarding: Object.fromEntries(ONBOARDING_EVENTS.map((k) => [k, { mitglied: inc(), gast: inc() }])),
  sessions: { mitglied: inc(), gast: inc() }, rounds: { mitglied: inc(), gast: inc() }, actions: { mitglied: inc(), gast: inc() },
  durations: { mitglied: Object.fromEntries(THRESHOLD_KEYS.map((k) => [k, inc()])), gast: Object.fromEntries(THRESHOLD_KEYS.map((k) => [k, inc()])) },
}
const d1 = dayStr(-1)
// A day document that already contains EVERY key (written by the console / disabled rules) must
// still accept normal flushes: the 1000-expressions-per-request limit applies to the whole request.
await env.withSecurityRulesDisabled(async (c) => {
  const d = c.firestore()
  const typed = () => ({ mitglied: 5, gast: 5 })
  await setDoc(doc(d, 'usageStats', F(d1)), Object.fromEntries(USAGE_FEATURES.map((k) => [k, typed()])))
  await setDoc(doc(d, 'usageStats', V(d1)), Object.fromEntries(USAGE_VIEWS.map((k) => [k, typed()])))
  await setDoc(doc(d, 'usageStats', d1), {
    sessions: typed(), rounds: typed(), actions: typed(), onboarding: Object.fromEntries(ONBOARDING_EVENTS.map((k) => [k, typed()])), pwa: { standalone: 1, browser: 1 },
    durations: { mitglied: Object.fromEntries(THRESHOLD_KEYS.map((k) => [k, 1])), gast: Object.fromEntries(THRESHOLD_KEYS.map((k) => [k, 1])) },
  })
})
const some = (keys, n) => Object.fromEntries(keys.slice(0, n).map((k) => [k, { mitglied: inc(), gast: inc() }]))
await t('FULL feature doc: single increment', updateDoc(ref(out, F(d1)), { 'practice.gast': inc() }))
await t('FULL feature doc: 5 features in one flush', setDoc(ref(out, F(d1)), some(USAGE_FEATURES, 5), { merge: true }))
await t('FULL view doc: single increment', updateDoc(ref(out, V(d1)), { 'bahnen.gast': inc() }))
await t('FULL view doc: 6 views in one flush', setDoc(ref(out, V(d1)), some(USAGE_VIEWS, 6), { merge: true }))
const { onboarding: allOnb, ...coreNoOnb } = allCore
await t('FULL core doc: sessions+rounds+actions+pwa+durations in one flush', setDoc(ref(out, d1), coreNoOnb, { merge: true }))
await t('FULL core doc: onboarding events in one flush', setDoc(ref(out, d1), { onboarding: allOnb }, { merge: true }))
await t('FULL core doc: single increment', updateDoc(ref(out, d1), { 'sessions.gast': inc() }))

// ---- write: rejected
await t('day 3 days ago is rejected', setDoc(ref(out, dayStr(-3)), { sessions: { gast: inc() } }, { merge: true }), false)
await t('day 2 days ahead is rejected', setDoc(ref(out, dayStr(2)), { sessions: { gast: inc() } }, { merge: true }), false)
await t('_f / _v for an old day is rejected', setDoc(ref(out, F(dayStr(-5))), { practice: { gast: inc() } }, { merge: true }), false)
await t('year-old day is rejected', setDoc(ref(out, '2020-01-01'), { sessions: { gast: inc() } }, { merge: true }), false)
for (const bad of ['today', '2026-1-5', '2026-13-01', '2026-12-32', `${today}x`, `${today}_x`, `${today}_f_f`, `${today}_`, '0000-00-00', '2026-02-31', today.replace(/-/g, '/')]) {
  await t(`bad doc id "${bad}" is rejected`, setDoc(ref(out, bad), { sessions: { gast: inc() } }, { merge: true }), false)
}
await t('core doc rejects feature keys', setDoc(ref(out), { features: { practice: { gast: inc() } } }, { merge: true }), false)
await t('core doc rejects views key', setDoc(ref(out), { views: { start: { gast: inc() } } }, { merge: true }), false)
await t('unknown top-level key (userId) is rejected', setDoc(ref(out), { userId: 'abc' }, { merge: true }), false)
await t('unknown top-level key (uid counter) is rejected', setDoc(ref(out), { users: { abc: inc() } }, { merge: true }), false)
await t('unknown type key is rejected', setDoc(ref(out), { sessions: { admin: inc() } }, { merge: true }), false)
await t('unknown feature key is rejected', setDoc(ref(out, F()), { someUid123: { gast: inc() } }, { merge: true }), false)
await t('feature key in the view doc is rejected', setDoc(ref(out, V()), { practice: { gast: inc() } }, { merge: true }), false)
await t('unknown view key is rejected', setDoc(ref(out, V()), { 'admin-statistik': { gast: inc() } }, { merge: true }), false)
await t('unknown type in a feature is rejected', setDoc(ref(out, F()), { practice: { uid42: inc() } }, { merge: true }), false)
await t('unknown duration key is rejected', setDoc(ref(out), { durations: { gast: { ge2m: inc() } } }, { merge: true }), false)
await t('string value is rejected', setDoc(ref(out), { sessions: { gast: 'x' } }, { merge: true }), false)
await t('string value in a feature is rejected', setDoc(ref(out, F()), { practice: { gast: 'x'.repeat(1000) } }, { merge: true }), false)
await t('float value is rejected', setDoc(ref(out), { sessions: { gast: 1.5 } }, { merge: true }), false)
await t('map instead of number is rejected', setDoc(ref(out), { sessions: { gast: { a: 1 } } }, { merge: true }), false)
await t('negative increment (decrease) is rejected', setDoc(ref(out), { sessions: { gast: inc(-1) } }, { merge: true }), false)
await t('negative increment in a feature is rejected', setDoc(ref(out, F()), { practice: { gast: inc(-1) } }, { merge: true }), false)
await t('overwrite with a lower value is rejected', setDoc(ref(out), { sessions: { gast: 1 } }, { merge: true }), false)
await t('huge increment (>200) is rejected', setDoc(ref(out), { sessions: { gast: inc(201) } }, { merge: true }), false)
await t('huge increment in a view is rejected', setDoc(ref(out, V()), { start: { gast: inc(201) } }, { merge: true }), false)
await t('increment of exactly 200 is accepted', setDoc(ref(out), { sessions: { gast: inc(200) } }, { merge: true }))
await t('PII string field is rejected', setDoc(ref(out), { email: 'a@b.ch' }, { merge: true }), false)
await t('whole-doc overwrite that drops counters is rejected', setDoc(ref(out), { sessions: { gast: 1 } }), false)
await t('whole-doc overwrite that drops a feature is rejected', setDoc(ref(out, F()), { practice: { gast: 99 } }), false)
await t('removing a key (deleteField) is rejected', updateDoc(ref(out), { rounds: deleteField() }), false)

// ---- delete / read
await t('visitor cannot delete', deleteDoc(ref(out)), false)
await t('member cannot delete', deleteDoc(ref(mem)), false)
await t('admin cannot delete either', deleteDoc(ref(adm)), false)
await t('logged-out cannot read', getDoc(ref(out)), false)
await t('member cannot read', getDoc(ref(mem)), false)
await t('anonymous cannot read', getDoc(ref(anon)), false)
await t('Turnierleiter cannot read', getDoc(ref(lead)), false)
await t('visitor cannot list', getDocs(collection(out, 'usageStats')), false)
await t('admin reads a day', getDoc(ref(adm)))
await t('admin reads a feature doc', getDoc(ref(adm, F())))
await t('visitor cannot read a feature doc', getDoc(ref(out, F())), false)
await t('admin lists', getDocs(collection(adm, 'usageStats')))
await t('admin can write too (like anyone)', setDoc(ref(adm), { sessions: { mitglied: inc() } }, { merge: true }))

await env.cleanup()
console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
