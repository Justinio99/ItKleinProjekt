import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import {
  BUCKETS,
  IDLE_MS,
  ONBOARDING_EVENTS,
  PWA_MODES,
  RANGES,
  SESSION_KEY,
  THRESHOLD_KEYS,
  THRESHOLDS,
  USAGE_FEATURES,
  USAGE_VIEWS,
  USAGE_VIEWS_IGNORED,
  aggregateUsage,
  bucketize,
  createBuffer,
  createSession,
  dayKey,
  dayRange,
  durationBuckets,
  commitBody,
  fieldPath,
  planWrites,
  WRITE_CHUNK,
  isAllowedPath,
  leafPaths,
  mergeDayDocs,
  nest,
  rangeDays,
} from '../src/lib/usageCore.js'
import { FEATURES, FEATURE_KEYS } from '../src/lib/features.js'
import { applyBlock, usageRulesBlock } from '../tools/genUsageRules.mjs'
import { niceMax, shortLabel } from '../src/lib/usageChart.js'

const memStorage = () => {
  const m = new Map()
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    dump: () => Object.fromEntries(m),
  }
}
const MIN = 60 * 1000

describe('bucketing', () => {
  it('maps active time to the display buckets', () => {
    expect(bucketize(0)).toBe('lt1m')
    expect(bucketize(59_999)).toBe('lt1m')
    expect(bucketize(MIN)).toBe('1to5m')
    expect(bucketize(5 * MIN - 1)).toBe('1to5m')
    expect(bucketize(5 * MIN)).toBe('5to15m')
    expect(bucketize(15 * MIN)).toBe('15to30m')
    expect(bucketize(30 * MIN)).toBe('gt30m')
    expect(bucketize(NaN)).toBe('lt1m')
    expect(BUCKETS.map((b) => b.key)).toEqual(['lt1m', '1to5m', '5to15m', '15to30m', 'gt30m'])
  })

  it('derives buckets from sessions + reached thresholds', () => {
    expect(durationBuckets(10, { ge1m: 6, ge5m: 3, ge15m: 1, ge30m: 0 })).toEqual({
      lt1m: 4, '1to5m': 3, '5to15m': 2, '15to30m': 1, gt30m: 0,
    })
    // counters arrive independently: never negative, never more than sessions
    const odd = durationBuckets(2, { ge1m: 5, ge5m: 9, ge15m: 9, ge30m: 9 })
    expect(Object.values(odd).every((v) => v >= 0)).toBe(true)
    expect(Object.values(odd).reduce((a, b) => a + b, 0)).toBe(2)
    expect(durationBuckets(0, undefined)).toEqual({ lt1m: 0, '1to5m': 0, '5to15m': 0, '15to30m': 0, gt30m: 0 })
  })

  it('uses UTC day keys', () => {
    expect(dayKey(new Date('2026-12-09T23:59:59Z'))).toBe('2026-12-09')
    expect(dayKey(new Date('2026-12-10T00:00:00Z'))).toBe('2026-12-10')
    expect(dayRange(3, new Date('2026-03-01T10:00:00Z'))).toEqual(['2026-02-27', '2026-02-28', '2026-03-01'])
  })

  it('12-month range starts on the 1st of the month 11 months ago', () => {
    const d = rangeDays('12m', new Date('2026-12-09T10:00:00Z'))
    expect(d[0]).toBe('2026-01-01')
    expect(d.at(-1)).toBe('2026-12-09')
    expect(new Set(d.map((x) => x.slice(0, 7))).size).toBe(12)
    expect(rangeDays('7d', new Date('2026-12-09T10:00:00Z'))).toHaveLength(7)
    expect(rangeDays('30d')).toHaveLength(30)
  })
})

describe('counter buffer', () => {
  it('sums increments per day and nests the paths', () => {
    const b = createBuffer()
    b.add('2026-12-09', 'sessions.gast')
    b.add('2026-12-09', 'sessions.gast')
    b.add('2026-12-09', 'features.practice.mitglied', 3)
    b.add('2026-12-10', 'rounds.gast')
    b.add('2026-12-10', 'bad', 0)
    b.add('2026-12-10', 'bad', -2)
    b.add('2026-12-10', 'bad', NaN)
    expect(b.drain()).toEqual({
      '2026-12-09': { sessions: { gast: 2 }, features: { practice: { mitglied: 3 } } },
      '2026-12-10': { rounds: { gast: 1 } },
    })
    expect(b.isEmpty()).toBe(true)
    expect(nest({ 'a.b': 1, 'a.c': 2 })).toEqual({ a: { b: 1, c: 2 } })
    expect(leafPaths({ a: { b: 1, c: { d: 2 } } })).toEqual(['a.b', 'a.c.d'])
  })

  it('allow-list: only known paths are valid', () => {
    expect(isAllowedPath('sessions.gast')).toBe(true)
    expect(isAllowedPath('sessions.mitglied')).toBe(true)
    expect(isAllowedPath('durations.gast.ge5m')).toBe(true)
    expect(isAllowedPath('features.practice.gast')).toBe(true)
    expect(isAllowedPath('views.bahnen.mitglied')).toBe(true)
    expect(isAllowedPath('pwa.standalone')).toBe(true)
    expect(isAllowedPath('onboarding.skip.gast')).toBe(true)
    for (const bad of [
      'sessions', 'sessions.admin', 'sessions.gast.x', 'userId', 'durations.gast.ge2m', 'features.nope.gast',
      'features.practice_10.gast', 'views.admin-statistik.gast', 'views.rollen.mitglied', 'pwa.gast', 'onboarding.view.gast',
      'features.club_top3.mitglied', 'users.abc.gast',
    ]) expect(isAllowedPath(bad), bad).toBe(false)
  })
})

describe('write planning', () => {
  const flat = {
    'sessions.gast': 2, 'pwa.browser': 1, 'durations.gast.ge1m': 1, 'onboarding.open.gast': 1,
    'features.practice.gast': 1, 'features.hole_info.mitglied': 3, 'features.live_view.gast': 1,
    'features.head_to_head.gast': 1, 'features.season_view.gast': 1,
    'views.turnier-live.gast': 1, 'views.start.gast': 4,
  }
  it('splits into core / _f / _v documents and chunks the key-heavy ones', () => {
    const plan = planWrites('2026-12-09', flat)
    expect(plan.map((p) => p.id)).toEqual(['2026-12-09', '2026-12-09_f', '2026-12-09_f', '2026-12-09_v'])
    expect(plan[0].flat).toEqual({ 'sessions.gast': 2, 'pwa.browser': 1, 'durations.gast.ge1m': 1, 'onboarding.open.gast': 1 })
    expect(plan[1].flat).toEqual({ 'practice.gast': 1, 'hole_info.mitglied': 3, 'live_view.gast': 1, 'head_to_head.gast': 1 })
    expect(plan[2].flat).toEqual({ 'season_view.gast': 1 })
    expect(plan[3].flat).toEqual({ 'turnier-live.gast': 1, 'start.gast': 4 })
    for (const p of plan.filter((x) => x.id.length > 10)) expect(new Set(Object.keys(p.flat).map((k) => k.split('.')[0])).size).toBeLessThanOrEqual(WRITE_CHUNK)
    expect(planWrites('2026-12-09', {})).toEqual([])
  })
  it('builds a REST commit with increment transforms and quoted field paths', () => {
    expect(fieldPath('turnier-live.gast')).toBe('`turnier-live`.gast')
    expect(fieldPath('durations.gast.ge1m')).toBe('durations.gast.ge1m')
    const body = commitBody('proj', planWrites('2026-12-09', { 'views.turnier-live.gast': 2, 'sessions.mitglied': 1 }))
    expect(body.writes).toHaveLength(2)
    expect(body.writes[0].transform.document).toBe('projects/proj/databases/(default)/documents/usageStats/2026-12-09')
    expect(body.writes[0].transform.fieldTransforms).toEqual([{ fieldPath: 'sessions.mitglied', increment: { integerValue: '1' } }])
    expect(body.writes[1].transform.document).toMatch(/usageStats\/2026-12-09_v$/)
    expect(body.writes[1].transform.fieldTransforms[0]).toEqual({ fieldPath: '`turnier-live`.gast', increment: { integerValue: '2' } })
    // only transforms: nothing else (no user data) can be in the body
    expect(JSON.stringify(body)).not.toMatch(/"(uid|email|userId|token)"/)
  })
  it('snapshot / restore keeps counters over a reload and drops garbage', () => {
    const b = createBuffer()
    b.add('2026-12-09', 'sessions.gast')
    const snap = JSON.parse(JSON.stringify(b.snapshot()))
    const c = createBuffer()
    c.restore({ ...snap, 'nope': { 'sessions.gast': 1 }, '2026-12-10': { 'userId.abc': 5, 'rounds.gast': 2 } })
    expect(c.drainFlat()).toEqual({ '2026-12-09': { 'sessions.gast': 1 }, '2026-12-10': { 'rounds.gast': 2 } })
    expect(c.isEmpty()).toBe(true)
    c.restore('garbage')
    expect(c.isEmpty()).toBe(true)
  })
})

describe('session tracker (no identifiers, only elapsed time)', () => {
  const setup = (opts = {}) => {
    let t = 1_000_000
    const storage = opts.storage || memStorage()
    const s = createSession({ storage, now: () => t })
    return { s, storage, tick: (ms) => (t += ms), at: () => t }
  }

  it('counts a session once and survives a reload', () => {
    const a = setup()
    expect(a.s.start(true)).toBe(true)
    a.s.markCounted()
    a.tick(2 * MIN)
    a.s.hide() // reload: pagehide
    a.tick(1000)
    const b = createSession({ storage: a.storage, now: a.at })
    expect(b.start(true)).toBe(false) // same session
    expect(b.counted).toBe(true)
    expect(b.activeMs()).toBeGreaterThanOrEqual(2 * MIN)
  })

  it('ends the session after 30 minutes in the background', () => {
    const { s, tick } = setup()
    s.start(true)
    s.markCounted()
    tick(MIN)
    s.hide()
    tick(IDLE_MS - 1000)
    expect(s.show()).toBe(false) // still the same session
    s.hide()
    tick(IDLE_MS + 1000)
    expect(s.show()).toBe(true) // new session
    expect(s.counted).toBe(false)
    expect(s.activeMs()).toBe(0)
  })

  it('credits each duration threshold exactly once, only for active time', () => {
    const { s, tick } = setup()
    s.start(true)
    tick(30_000)
    expect(s.dueThresholds()).toEqual([])
    expect(s.nextThresholdIn()).toBe(THRESHOLDS.ge1m - 30_000)
    tick(31_000)
    expect(s.dueThresholds()).toEqual(['ge1m'])
    expect(s.dueThresholds()).toEqual([])
    s.hide()
    tick(20 * MIN) // background time does not count
    s.show()
    expect(s.dueThresholds()).toEqual([])
    tick(4 * MIN)
    expect(s.dueThresholds()).toEqual(['ge5m'])
    tick(30 * MIN)
    expect(s.dueThresholds()).toEqual(['ge15m', 'ge30m'])
    expect(s.nextThresholdIn()).toBe(null)
    expect(THRESHOLD_KEYS).toEqual(['ge1m', 'ge5m', 'ge15m', 'ge30m'])
  })

  it('counts a feature at most once per session', () => {
    const { s } = setup()
    s.start(true)
    expect(s.once('f:practice:gast')).toBe(true)
    expect(s.once('f:practice:gast')).toBe(false)
    expect(s.once('f:practice:mitglied')).toBe(true)
  })

  it('stores nothing but timing + markers: no id, no random value', () => {
    const { s, storage, tick } = setup()
    s.start(true)
    s.markCounted()
    s.once('f:practice:gast')
    tick(2 * MIN)
    s.dueThresholds()
    s.hide()
    const dump = storage.dump()
    expect(Object.keys(dump)).toEqual([SESSION_KEY])
    const snap = s.snapshot()
    expect(Object.keys(snap).sort()).toEqual(['activeMs', 'activeSince', 'counted', 'hiddenAt', 'once', 'reached'])
    // two sessions with the same inputs are byte-identical -> nothing random / unique is stored
    const other = setup()
    other.s.start(true)
    other.s.markCounted()
    other.s.once('f:practice:gast')
    other.tick(2 * MIN)
    other.s.dueThresholds()
    other.s.hide()
    expect(other.storage.dump()[SESSION_KEY]).toBe(dump[SESSION_KEY])
  })

  it('works without storage (private mode)', () => {
    const s = createSession({ storage: null })
    expect(s.start(true)).toBe(true)
    expect(() => s.hide()).not.toThrow()
  })
})

describe('no-identifier guarantee (static)', () => {
  const read = (f) => readFileSync(new URL(`../src/lib/${f}`, import.meta.url), 'utf8')
  const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
  const files = ['usage.js', 'usageCore.js']

  it('usage code uses no persistent storage, cookies, ids or identifiers', () => {
    for (const f of files) {
      const src = strip(read(f))
      for (const bad of ['localStorage', 'document.cookie', 'indexedDB', 'randomUUID', 'crypto.', 'currentUser', 'getIdToken', '.uid', 'userId', 'fingerprint', 'navigator.userAgent', 'sendBeacon', 'gtag', 'dataLayer']) {
        expect(src.includes(bad), `${f} contains ${bad}`).toBe(false)
      }
    }
  })
  it('Math.random is only used for the flush jitter', () => {
    const src = strip(read('usage.js'))
    expect((src.match(/Math\.random/g) || []).length).toBe(1)
    expect(src).toMatch(/FLUSH_MIN_MS \+ Math\.random\(\) \* FLUSH_JITTER_MS/)
  })
  it('only counters are written (increment), never user data', () => {
    const src = strip(read('usage.js'))
    expect(src).toMatch(/fs\.increment/)
    expect(src).not.toMatch(/serverTimestamp|updatedAt|createdAt/)
  })
  it('Google Analytics is gone from the whole app', () => {
    const walk = (dir) => readdirSync(dir).flatMap((n) => {
      const p = join(dir, n)
      return statSync(p).isDirectory() ? walk(p) : [p]
    })
    const root = new URL('../src', import.meta.url).pathname
    for (const f of walk(root)) {
      const src = readFileSync(f, 'utf8')
      expect(/firebase\/analytics|lib\/analytics|gtag|dataLayer|stores\/consent|ConsentBanner|measurementId/.test(src), f).toBe(false)
    }
    expect(readFileSync(new URL('../index.html', import.meta.url), 'utf8')).not.toMatch(/gtag|dataLayer|consent/i)
  })
})

describe('allow-lists stay in sync', () => {
  it('usage features are real, available feature keys without state-derived milestones', () => {
    for (const k of USAGE_FEATURES) {
      expect(FEATURE_KEYS).toContain(k)
      expect(FEATURES[k].usage).not.toBe(false)
    }
    for (const k of ['club_top3', 'club_first', 'practice_10', 'tournament_win', 'email_verified', 'pwa_installed']) {
      expect(USAGE_FEATURES).not.toContain(k)
    }
  })

  it('every router name is either counted or explicitly ignored', () => {
    const src = readFileSync(new URL('../src/router/index.js', import.meta.url), 'utf8')
    const names = [...src.matchAll(/name:\s*'([^']+)'/g)].map((m) => m[1])
    expect(names.length).toBeGreaterThan(20)
    for (const n of names) {
      expect(USAGE_VIEWS.includes(n) || USAGE_VIEWS_IGNORED.includes(n), `route "${n}" is in neither list`).toBe(true)
    }
    expect(USAGE_VIEWS.filter((n) => USAGE_VIEWS_IGNORED.includes(n))).toEqual([])
    expect(USAGE_VIEWS.every((n) => names.includes(n))).toBe(true)
  })

  it('firestore.rules contains exactly the generated usageStats block', () => {
    const rules = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8')
    expect(applyBlock(rules)).toBe(rules)
    const block = usageRulesBlock()
    for (const k of [...USAGE_FEATURES, ...USAGE_VIEWS, ...PWA_MODES, ...THRESHOLD_KEYS, ...ONBOARDING_EVENTS]) {
      expect(block.includes(`'${k}'`), k).toBe(true)
    }
    expect(block).toContain('allow get, list: if isAdmin();')
    expect(block).toContain('allow delete: if false;')
  })
})

describe('aggregation', () => {
  const days = ['2026-12-07', '2026-12-08', '2026-12-09']
  const raw = {
    '2026-12-08': { sessions: { mitglied: 4, gast: 6 }, rounds: { mitglied: 2, gast: 1 }, durations: { mitglied: { ge1m: 3, ge5m: 2, ge15m: 1 }, gast: { ge1m: 2, ge5m: 0 } }, pwa: { standalone: 3, browser: 7 }, onboarding: { open: { gast: 5 }, skip: { gast: 3 }, complete: { gast: 2 }, try: { gast: 1 } } },
    '2026-12-08_f': { practice: { mitglied: 2, gast: 1 }, hole_info: { gast: 5 } },
    '2026-12-08_v': { start: { mitglied: 4, gast: 6 }, bahnen: { gast: 2 } },
    '2026-12-09': { sessions: { gast: 2 } },
    '2026-12-09_f': { practice: { mitglied: 1 } },
  }

  it('joins the three documents of a day', () => {
    const m = mergeDayDocs(raw)
    expect(Object.keys(m).sort()).toEqual(['2026-12-08', '2026-12-09'])
    expect(m['2026-12-08'].features.hole_info.gast).toBe(5)
    expect(m['2026-12-08'].views.start.mitglied).toBe(4)
    expect(m['2026-12-08'].sessions.gast).toBe(6)
  })

  it('computes KPIs, series, rankings, buckets and onboarding', () => {
    const a = aggregateUsage(mergeDayDocs(raw), days)
    expect(a.empty).toBe(false)
    expect(a.sessions).toEqual({ mitglied: 4, gast: 8, total: 12 })
    expect(a.rounds.total).toBe(3)
    expect(a.series.map((s) => [s.key, s.mitglied, s.gast])).toEqual([
      ['2026-12-07', 0, 0], ['2026-12-08', 4, 6], ['2026-12-09', 0, 2],
    ])
    expect(a.featureRank[0]).toMatchObject({ key: 'hole_info', mitglied: 0, gast: 5, total: 5 })
    expect(a.featureRank[1]).toMatchObject({ key: 'practice', mitglied: 3, gast: 1, total: 4 })
    expect(a.viewRank[0].key).toBe('start')
    expect(a.sessionsPerDay).toBe(4)
    expect(a.pwa).toEqual({ standalone: 3, browser: 7 })
    const total = a.buckets.reduce((s, b) => s + b.total, 0)
    expect(total).toBe(12) // every session lands in exactly one bucket
    expect(a.buckets.find((b) => b.key === '1to5m').mitglied).toBe(1) // 3 reached 1 min, 2 reached 5
    expect(a.medianBucket.key).toBe('lt1m')
    expect(a.onboarding.map((o) => [o.key, o.total])).toEqual([['open', 5], ['skip', 3], ['complete', 2], ['try', 1]])
  })

  it('groups by month for the 12-month range', () => {
    const d = { '2026-11-30': { sessions: { gast: 1 } }, '2026-12-01': { sessions: { gast: 2 } }, '2026-12-09': { sessions: { mitglied: 3 } } }
    const a = aggregateUsage(d, ['2026-11-30', '2026-12-01', '2026-12-09'], 'month')
    expect(a.series).toEqual([
      { key: '2026-11', mitglied: 0, gast: 1 },
      { key: '2026-12', mitglied: 3, gast: 2 },
    ])
    expect(RANGES['12m'].group).toBe('month')
  })

  it('reports an empty state and ignores garbage values', () => {
    expect(aggregateUsage({}, days).empty).toBe(true)
    expect(aggregateUsage(undefined, []).empty).toBe(true)
    const a = aggregateUsage({ '2026-12-09': { sessions: { gast: 'x', mitglied: -4 }, features: { practice: { gast: NaN } } } }, ['2026-12-09'])
    expect(a.sessions.total).toBe(0)
    expect(a.featureRank).toEqual([])
    expect(a.medianBucket).toBe(null)
  })

  it('chart helpers', () => {
    expect(niceMax(0)).toBe(5)
    expect(niceMax(7)).toBe(10)
    expect(niceMax(13)).toBe(20)
    expect(niceMax(101)).toBe(200)
    expect(shortLabel('2026-12-09')).toBe('9.12.')
    expect(shortLabel('2026-12')).toBe('Dez')
  })
})
