import { describe, expect, it } from 'vitest'
import {
  DEFAULT_TARGET,
  PRACTICE_KEY,
  allHoleStats,
  countedSessions,
  createSession,
  holePracticeStats,
  holeTrend,
  holesLabel,
  normalizeHoles,
  practiceTotals,
  readPractice,
  sanitizeData,
  sessionHoleStats,
  sessionSummary,
  writePractice,
} from '../src/lib/practice'
import { practiceMilestoneKeys, practiceSessionsFromUses } from '../src/lib/practiceBadges'
import { badgeLevels } from '../src/lib/badges'
import { FEATURES, exploreKeys } from '../src/lib/features'

const T0 = Date.UTC(2026, 5, 1, 10)
const DAY = 86400000

/** Session helper: attempts = [[hole, strokes], …] */
function session(id, dayOffset, holes, target, attempts) {
  const startedAt = T0 + dayOffset * DAY
  return {
    id,
    startedAt,
    endedAt: startedAt + 3600000,
    holes,
    target,
    attempts: attempts.map(([h, s], i) => ({ h, s, t: startedAt + i * 60000 })),
  }
}
function memoryStorage() {
  const m = new Map()
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  }
}

describe('practice: sessions & storage', () => {
  it('creates a session with sorted unique holes and a default target of 2', () => {
    const s = createSession([7, 3, 3, 25, 0], undefined, T0)
    expect(s.holes).toEqual([3, 7])
    expect(s.target).toBe(DEFAULT_TARGET)
    expect(s.attempts).toEqual([])
    expect(() => createSession([])).toThrow()
  })

  it('normalizes holes', () => {
    expect(normalizeHoles(['2', 1, 19, null, 2])).toEqual([1, 2])
  })

  it('round-trips through storage and drops corrupt entries', () => {
    const st = memoryStorage()
    const data = {
      v: 1,
      active: { id: 'a', startedAt: T0, holes: [5], target: 3, attempts: [{ h: 5, s: 2, t: T0 }] },
      sessions: [
        session('s1', 0, [1], 2, [[1, 1], [1, 3]]),
        { id: 'bad', holes: [], attempts: [] },
        session('empty', 1, [2], 2, []),
        { id: 's2', startedAt: T0 + DAY, holes: [2], target: 9, attempts: [{ h: 2, s: 8 }, { h: 2, s: 2, t: T0 + DAY }] },
      ],
      lastSetup: { holes: [5], target: 3 },
    }
    expect(writePractice(data, st)).toBe(true)
    const back = readPractice(st)
    expect(back.active.id).toBe('a')
    expect(back.sessions.map((s) => s.id)).toEqual(['s1', 's2'])
    expect(back.sessions[1].target).toBe(2) // invalid target → default
    expect(back.sessions[1].attempts).toHaveLength(1) // strokes 8 invalid
    expect(back.lastSetup).toEqual({ holes: [5], target: 3 })
  })

  it('never throws on garbage storage', () => {
    const st = memoryStorage()
    st.setItem(PRACTICE_KEY, '{not json')
    expect(readPractice(st)).toEqual(sanitizeData(null))
    expect(readPractice(undefined)).toEqual(sanitizeData(null))
  })

  it('counts sessions: finished with attempts + running once it has an attempt', () => {
    const d = sanitizeData({ sessions: [session('s1', 0, [1], 2, [[1, 2]])] })
    expect(countedSessions(d)).toBe(1)
    d.active = createSession([2], 2, T0)
    expect(countedSessions(d)).toBe(1)
    d.active.attempts.push({ h: 2, s: 3, t: T0 })
    expect(countedSessions(d)).toBe(2)
  })
})

describe('practice: per-hole stats', () => {
  const data = sanitizeData({
    sessions: [
      session('s1', 0, [3, 4], 2, [[3, 4], [3, 3], [3, 3], [4, 1]]),
      session('s2', 1, [3], 2, [[3, 2], [3, 3], [3, 1]]),
      session('s3', 2, [3], 1, [[3, 1], [3, 2]]),
    ],
  })

  it('computes attempts, ace rate, average, best and success rate (target per session)', () => {
    const s = holePracticeStats(data, 3)
    expect(s.attempts).toBe(8)
    expect(s.aces).toBe(2)
    expect(s.aceRate).toBe(0.25)
    expect(s.average).toBe(2.38) // 19 / 8
    expect(s.best).toBe(1)
    // successes: s1: none (4,3,3) · s2: 2 and 1 → 2 · s3 (target 1): only the 1 → 1  ⇒ 3/8
    expect(s.successes).toBe(3)
    expect(s.successRate).toBe(0.375)
    expect(s.sessions).toBe(3)
  })

  it('returns empty values for a hole without attempts', () => {
    const s = holePracticeStats(data, 9)
    expect(s).toMatchObject({ attempts: 0, aceRate: null, average: null, successRate: null })
    expect(s.trend.direction).toBe('none')
    expect(allHoleStats(data)).toHaveLength(18)
  })

  it('trend over the last sessions: better / worse / same / none', () => {
    const s = holePracticeStats(data, 3)
    expect(s.points.map((p) => p.average)).toEqual([3.33, 2, 1.5])
    expect(s.trend.direction).toBe('better') // 1.5 vs mean(3.33, 2) = 2.67
    expect(holeTrend([{ average: 2 }, { average: 3 }]).direction).toBe('worse')
    expect(holeTrend([{ average: 2 }, { average: 2.02 }]).direction).toBe('same')
    expect(holeTrend([{ average: 2 }]).direction).toBe('none')
  })

  it('includes the running session in the stats', () => {
    const d = { ...data, active: { ...createSession([3], 2, T0 + 3 * DAY), attempts: [{ h: 3, s: 1, t: T0 + 3 * DAY }] } }
    const s = holePracticeStats(d, 3)
    expect(s.sessions).toBe(4)
    expect(s.points).toHaveLength(4)
  })

  it('summarizes a session and the totals', () => {
    const sum = sessionSummary(data.sessions[0])
    expect(sum).toMatchObject({ holes: [3, 4], attempts: 4, aces: 1 })
    expect(sessionHoleStats(data.sessions[0], 4)).toMatchObject({ attempts: 1, aceRate: 1 })
    const tot = practiceTotals(data)
    expect(tot).toMatchObject({ sessions: 3, attempts: 9, holes: 2 })
  })

  it('labels hole lists', () => {
    expect(holesLabel([3])).toBe('3')
    expect(holesLabel([1, 2, 3, 7, 9, 10])).toBe('1–3, 7, 9, 10')
    expect(holesLabel(Array.from({ length: 18 }, (_, i) => i + 1))).toBe('Alle 18 Bahnen')
  })
})

describe('practice: badges', () => {
  it('milestone keys for 1 / 10 / 50 sessions', () => {
    expect(practiceMilestoneKeys(0)).toEqual([])
    expect(practiceMilestoneKeys(1)).toEqual(['practice_1'])
    expect(practiceMilestoneKeys(9)).toEqual(['practice_1'])
    expect(practiceMilestoneKeys(10)).toEqual(['practice_1', 'practice_10'])
    expect(practiceMilestoneKeys(50)).toEqual(['practice_1', 'practice_10', 'practice_50'])
  })

  it('«Trainingsfleiss» is tiered bronze/silver/gold from milestones or a local count', () => {
    const uses = (n) => Object.fromEntries(practiceMilestoneKeys(n).map((k) => [k, T0]))
    expect(badgeLevels([], { uses: uses(0) }).practice_sessions).toBe(0)
    expect(badgeLevels([], { uses: uses(1) }).practice_sessions).toBe(1)
    expect(badgeLevels([], { uses: uses(10) }).practice_sessions).toBe(2)
    expect(badgeLevels([], { uses: uses(50) }).practice_sessions).toBe(3)
    expect(badgeLevels([], { uses: {}, practiceSessions: 12 }).practice_sessions).toBe(2)
    expect(practiceSessionsFromUses(uses(10))).toBe(10)
  })

  it('explorer key «practice» is available and counts for Entdecker', () => {
    expect(FEATURES.practice.available).toBe(true)
    expect(exploreKeys()).toContain('practice')
    expect(exploreKeys()).not.toContain('practice_10')
    expect(badgeLevels([], { uses: { practice: T0 } }).use_practice).toBe(1)
  })
})
