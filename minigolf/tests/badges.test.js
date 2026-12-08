import { describe, expect, it } from 'vitest'
import {
  BADGES,
  CATEGORIES,
  LEGACY_IDS,
  badgeLevels,
  badgeStates,
  diffAfterSave,
  legacyBaseline,
  pendingAnnouncements,
  seasonOf,
  weekIndex,
  longestWeekStreak,
  longestFormStreak,
  bestImprovements,
} from '../src/lib/badges'
import { FEATURES, exploreKeys, isFeatureKey, mergeUses, newUses, sanitizeUses } from '../src/lib/features'
import { clubRankFeatures } from '../src/stores/stats'
import { tournamentFeatureKeys } from '../src/lib/tournamentBadges'

// ---- fixtures ------------------------------------------------------------------------------
let seq = 0
/** A complete round on a local date; `holes` is an array of 18 or a constant per hole. */
function game(y, m, d, holes = 2, extra = {}) {
  const arr = Array.isArray(holes) ? holes : Array(18).fill(holes)
  const complete = extra.complete ?? true
  return {
    id: `g${++seq}`,
    date: new Date(y, m - 1, d, 12, 0, 0),
    holes: arr,
    total: arr.reduce((s, h) => s + (h || 0), 0),
    complete,
  }
}
/** A round with an exact total (spread over 18 holes, values 1..4). */
function total(t, y, m, d) {
  const arr = Array(18).fill(1)
  let rest = t - 18
  for (let i = 0; i < 18 && rest > 0; i++) {
    const add = Math.min(3, rest)
    arr[i] += add
    rest -= add
  }
  return game(y, m, d, arr)
}
const ctxWith = (...keys) => ({ uses: Object.fromEntries(keys.map((k) => [k, 1700000000000])) })
const lv = (games, id, ctx) => badgeLevels(games, ctx)[id]
const on = (games, id, ctx) => lv(games, id, ctx) > 0

describe('catalogue', () => {
  it('has 13 legacy + 31 new badges with unique ids, categories, icons, German texts and hints', () => {
    const features = { ...FEATURES }
    Object.keys(features).forEach((k) => (features[k] = { ...features[k], available: true }))
    const states = badgeStates([], { uses: {}, features })
    expect(states).toHaveLength(44)
    expect(new Set(states.map((b) => b.id)).size).toBe(44)
    const cats = new Set(CATEGORIES.map((c) => c.id))
    for (const b of states) {
      expect(cats.has(b.category), b.id).toBe(true)
      expect(b.icon && b.title && b.desc, b.id).toBeTruthy()
      expect(b.hint, `${b.id} needs a hint for locked state`).toBeTruthy()
      expect(b.unlocked).toBe(false)
    }
    expect(states.filter((b) => !LEGACY_IDS.includes(b.id))).toHaveLength(31)
  })

  it('hides badges of features that are not merged yet (available: false)', () => {
    const ids = badgeStates([], { uses: {} }).map((b) => b.id)
    expect(ids).toContain('use_live_view') // merged + wired
    expect(ids).toContain('use_season_view') // merged + wired
    expect(ids).toContain('use_hole_info') // merged + wired
    expect(ids).not.toContain('use_pwa_installed')
    expect(ids).toContain('use_share_image')
    const all = { uses: {}, features: { ...FEATURES, pwa_installed: { ...FEATURES.pwa_installed, available: true } } }
    expect(badgeStates([], all).map((b) => b.id)).toContain('use_pwa_installed')
  })
})

describe('Leistung', () => {
  it('improving (Immer besser): 3/5/8 personal-best improvements', () => {
    const games = [40, 39, 38, 37].map((t, i) => total(t, 2026, 5, 1 + i)) // 3 improvements
    expect(bestImprovements(games)).toBe(3)
    expect(lv(games, 'improving')).toBe(1)
    const more = [...games, total(36, 2026, 5, 5), total(35, 2026, 5, 6)]
    expect(lv(more, 'improving')).toBe(2)
    const gold = [...more, total(34, 2026, 5, 7), total(33, 2026, 5, 8), total(32, 2026, 5, 9)]
    expect(lv(gold, 'improving')).toBe(3)
    expect(lv([total(40, 2026, 5, 1), total(41, 2026, 5, 2)], 'improving')).toBe(0)
  })

  it('form_streak (Formkurve): 3 in a row better than the average of earlier rounds', () => {
    const base = [50, 50, 50].map((t, i) => total(t, 2026, 4, 1 + i))
    const three = [...base, total(45, 2026, 4, 5), total(44, 2026, 4, 6), total(43, 2026, 4, 7)]
    expect(longestFormStreak(three)).toBe(3)
    expect(on(three, 'form_streak')).toBe(true)
    const broken = [...base, total(45, 2026, 4, 5), total(60, 2026, 4, 6), total(43, 2026, 4, 7)]
    expect(on(broken, 'form_streak')).toBe(false)
    // fewer than 3 earlier rounds: no basis
    expect(on([total(50, 2026, 4, 1), total(40, 2026, 4, 2), total(39, 2026, 4, 3)], 'form_streak')).toBe(false)
  })

  it('no_five (Ohne Fünfer): complete round with every hole ≤ 4', () => {
    expect(on([game(2026, 5, 1, 4)], 'no_five')).toBe(true)
    expect(on([game(2026, 5, 1, [...Array(17).fill(2), 5])], 'no_five')).toBe(false)
    expect(on([game(2026, 5, 1, [...Array(10).fill(2), ...Array(8).fill(null)], { complete: false })], 'no_five')).toBe(false)
  })

  it('hardest_hole_ace (Angstgegner bezwungen): ace on the hole with the highest average so far', () => {
    const hard = (extra) => [...Array(17).fill(2), extra] // hole 18 is the hardest
    const five = [0, 1, 2, 3, 4].map((i) => game(2026, 5, 1 + i, hard(5)))
    expect(on([...five, game(2026, 5, 10, hard(1))], 'hardest_hole_ace')).toBe(true)
    // an ace elsewhere does not count
    expect(on([...five, game(2026, 5, 10, [1, ...Array(16).fill(2), 5])], 'hardest_hole_ace')).toBe(false)
    // not enough plays on the hole yet (< 5)
    expect(on([...five.slice(0, 4), game(2026, 5, 10, hard(1))], 'hardest_hole_ace')).toBe(false)
  })

  it('beat_handicap (Besser als dein Handicap): netto below 36 with a non-provisional handicap', () => {
    const base = [44, 44, 44].map((t, i) => total(t, 2026, 3, 1 + i)) // handicap 8 after 3 rounds
    expect(on([...base, total(40, 2026, 3, 5)], 'beat_handicap')).toBe(true) // 40 - 8 = 32 < 36
    expect(on([...base, total(46, 2026, 3, 5)], 'beat_handicap')).toBe(false) // 46 - 8 = 38
    // provisional handicap (only 2 earlier rounds) does not count
    expect(on([total(44, 2026, 3, 1), total(44, 2026, 3, 2), total(30, 2026, 3, 3)], 'beat_handicap')).toBe(false)
  })
})

describe('Ausdauer', () => {
  it('months (Monats-Stammgast): 3/6/12 different calendar months', () => {
    const m = (n) => Array.from({ length: n }, (_, i) => game(2026 + Math.floor(i / 12), (i % 12) + 1, 5))
    expect(lv(m(2), 'months')).toBe(0)
    expect(lv(m(3), 'months')).toBe(1)
    expect(lv(m(6), 'months')).toBe(2)
    expect(lv(m(12), 'months')).toBe(3)
    // same month twice counts once; same month in another year counts again
    expect(lv([game(2026, 5, 1), game(2026, 5, 20), game(2026, 6, 1), game(2027, 5, 1)], 'months')).toBe(1)
  })

  it('weekend_double (Wochenend-Doppel): Saturday and the following Sunday', () => {
    // 2026-12-05 is a Saturday, 2026-12-06 Sunday
    expect(new Date(2026, 11, 5).getDay()).toBe(6)
    expect(on([game(2026, 12, 5), game(2026, 12, 6)], 'weekend_double')).toBe(true)
    expect(on([game(2026, 12, 6), game(2026, 12, 12)], 'weekend_double')).toBe(false) // Sun + next Sat
    expect(on([game(2026, 12, 5), game(2026, 12, 5)], 'weekend_double')).toBe(false)
  })

  it('four_seasons (Vier Jahreszeiten): winter, spring, summer, autumn', () => {
    expect(seasonOf(new Date(2026, 11, 15))).toBe(0)
    expect(seasonOf(new Date(2026, 0, 15))).toBe(0)
    expect(seasonOf(new Date(2026, 2, 1))).toBe(1)
    expect(seasonOf(new Date(2026, 7, 31))).toBe(2)
    expect(seasonOf(new Date(2026, 10, 30))).toBe(3)
    const three = [game(2026, 1, 10), game(2026, 4, 10), game(2026, 7, 10)]
    expect(on(three, 'four_seasons')).toBe(false)
    expect(badgeStates(three, { uses: {} }).find((b) => b.id === 'four_seasons').progress).toEqual([3, 4])
    expect(on([...three, game(2026, 10, 10)], 'four_seasons')).toBe(true)
  })

  it('week_streak (Dranbleiber): 2/4/8 consecutive weeks', () => {
    const weeks = (n, gap = 7) => Array.from({ length: n }, (_, i) => game(2026, 3, 2 + i * gap)) // Mondays
    expect(weekIndex(new Date(2026, 2, 8))).toBe(weekIndex(new Date(2026, 2, 2))) // Mon..Sun same week
    expect(weekIndex(new Date(2026, 2, 9))).toBe(weekIndex(new Date(2026, 2, 2)) + 1)
    expect(lv(weeks(1), 'week_streak')).toBe(0)
    expect(lv(weeks(2), 'week_streak')).toBe(1)
    expect(lv(weeks(4), 'week_streak')).toBe(2)
    expect(lv(weeks(8), 'week_streak')).toBe(3)
    expect(longestWeekStreak(weeks(4, 14))).toBe(1) // every second week is not a streak
    // multiple rounds in one week count once
    expect(longestWeekStreak([game(2026, 3, 2), game(2026, 3, 3), game(2026, 3, 9)])).toBe(2)
  })

  it('holes_played (Bahnen-Marathon): 200/500/1000 holes (18 per round)', () => {
    const rounds = (n) => Array.from({ length: n }, (_, i) => game(2026, 1 + (i % 12), 1 + Math.floor(i / 12)))
    expect(lv(rounds(11), 'holes_played')).toBe(0) // 198
    expect(lv(rounds(12), 'holes_played')).toBe(1) // 216
    expect(lv(rounds(28), 'holes_played')).toBe(2) // 504
    expect(lv(rounds(56), 'holes_played')).toBe(3) // 1008
  })
})

describe('Entdecker (feature use)', () => {
  const single = [
    ['use_qr_host', 'qr_host'],
    ['use_qr_join', 'qr_join'],
    ['use_share_image', 'share_image'],
    ['use_handicap_view', 'handicap_view'],
    ['use_club_optin', 'club_optin'],
    ['use_club_compare', 'club_compare'],
    ['use_email_verified', 'email_verified'],
    ['use_profile_complete', 'profile_complete'],
    ['use_tournament_registered', 'tournament_registered'],
    ['use_live_view', 'live_view'],
    ['use_season_view', 'season_view'],
    ['use_hole_info', 'hole_info'],
  ]
  it.each(single)('%s unlocks with trackFeature(%s) only', (id, key) => {
    expect(on([], id, { uses: {} })).toBe(false)
    expect(on([], id, ctxWith(key))).toBe(true)
    expect(on([], id, ctxWith('qr_crowd'))).toBe(false)
  })

  const unmerged = [['use_pwa_installed', 'pwa_installed']]
  it.each(unmerged)('%s is hidden until the feature is available, then driven by %s', (id, key) => {
    expect(badgeStates([], ctxWith(key)).map((b) => b.id)).not.toContain(id)
    const features = { ...FEATURES, [key]: { ...FEATURES[key], available: true } }
    const ctx = { uses: ctxWith(key).uses, features }
    expect(badgeStates([], ctx).find((b) => b.id === id).unlocked).toBe(true)
    expect(badgeStates([], { uses: {}, features }).find((b) => b.id === id).unlocked).toBe(false)
  })

  it('explorer (Entdecker): tiers scale with the available features', () => {
    const keys = exploreKeys()
    expect(keys.length).toBe(12)
    expect(lv([], 'explorer', { uses: {} })).toBe(0)
    expect(lv([], 'explorer', ctxWith(...keys.slice(0, 3)))).toBe(0)
    expect(lv([], 'explorer', ctxWith(...keys.slice(0, 5)))).toBe(1) // ceil(12*0.35) = 5
    expect(lv([], 'explorer', ctxWith(...keys.slice(0, 9)))).toBe(2) // ceil(12*0.7) = 9
    expect(lv([], 'explorer', ctxWith(...keys))).toBe(3)
    // unmerged features do not count (and do not raise the bar)
    expect(lv([], 'explorer', ctxWith(...keys, 'pwa_installed'))).toBe(3)
    // once all 13 features exist, 13 are needed for gold
    const features = Object.fromEntries(Object.entries(FEATURES).map(([k, v]) => [k, { ...v, available: true }]))
    const all = exploreKeys(features)
    expect(all.length).toBe(13)
    expect(lv([], 'explorer', { uses: ctxWith(...keys).uses, features })).toBe(2) // 12 of 13: thresholds 5/10/13
    expect(lv([], 'explorer', { uses: ctxWith(...all).uses, features })).toBe(3)
  })
})

describe('Gemeinschaft', () => {
  it('group_game (Zusammen spielt sich’s besser) / qr_crowd (Volle Bahn) follow their feature keys', () => {
    expect(on([], 'group_game', { uses: {} })).toBe(false)
    expect(on([], 'group_game', ctxWith('group_game'))).toBe(true)
    expect(on([], 'qr_crowd', { uses: {} })).toBe(false)
    expect(on([], 'qr_crowd', ctxWith('qr_crowd'))).toBe(true)
  })

  it('club_rank (Klub-Spitze): Bronze top 3, Silber top 2, Gold first', () => {
    expect(lv([], 'club_rank', { uses: {} })).toBe(0)
    expect(lv([], 'club_rank', ctxWith('club_top3'))).toBe(1)
    expect(lv([], 'club_rank', ctxWith('club_top3', 'club_top2'))).toBe(2)
    expect(lv([], 'club_rank', ctxWith('club_top3', 'club_top2', 'club_first'))).toBe(3)
    const st = badgeStates([], ctxWith('club_top3', 'club_top2')).find((b) => b.id === 'club_rank')
    expect(st.tierName).toBe('Platz 1–2')
  })

  it('clubRankFeatures only counts with ≥ 3 members and shared ranks', () => {
    const club = [
      { uid: 'a', avg: 38, rounds: 5 },
      { uid: 'b', avg: 41, rounds: 5 },
      { uid: 'c', avg: 43, rounds: 5 },
      { uid: 'd', avg: 50, rounds: 5 },
    ]
    expect(clubRankFeatures(club, 'a')).toEqual(['club_top3', 'club_top2', 'club_first'])
    expect(clubRankFeatures(club, 'b')).toEqual(['club_top3', 'club_top2'])
    expect(clubRankFeatures(club, 'c')).toEqual(['club_top3'])
    expect(clubRankFeatures(club, 'd')).toEqual([])
    expect(clubRankFeatures(club, 'zzz')).toEqual([])
    expect(clubRankFeatures(club.slice(0, 2), 'a')).toEqual([]) // too few members
    const tie = [{ uid: 'a', avg: 40, rounds: 1 }, { uid: 'b', avg: 40, rounds: 1 }, { uid: 'c', avg: 45, rounds: 1 }]
    expect(clubRankFeatures(tie, 'b')).toEqual(['club_top3', 'club_top2', 'club_first'])
  })
})

describe('Turnier', () => {
  it.each([
    ['tournament_finished', 'tournament_finished'],
    ['marker_confirmed', 'marker_confirmed'],
    ['tournament_podium', 'tournament_podium'],
    ['tournament_win', 'tournament_win'],
  ])('%s unlocks with trackFeature(%s)', (id, key) => {
    expect(on([], id, { uses: {} })).toBe(false)
    expect(on([], id, ctxWith(key))).toBe(true)
  })

  const entry = (uid, id, tot, status = 'confirmed') => ({ id, uid, total: tot, aces: 0, status })
  const parts = ['a', 'b', 'c', 'd'].map((uid) => ({ uid, displayName: uid }))
  const closed = { status: 'abgeschlossen', countedRounds: 1 }
  const entries = [entry('a', '1', 34), entry('b', '2', 36), entry('c', '3', 40), entry('d', '4', 45)]

  it('tournamentFeatureKeys: finished / podium / win from the final leaderboard', () => {
    expect(tournamentFeatureKeys(closed, entries, parts, 'a')).toEqual(['tournament_finished', 'tournament_podium', 'tournament_win'])
    expect(tournamentFeatureKeys(closed, entries, parts, 'c')).toEqual(['tournament_finished', 'tournament_podium'])
    expect(tournamentFeatureKeys(closed, entries, parts, 'd')).toEqual(['tournament_finished'])
  })
  it('needs a closed tournament, a counted (confirmed) round and ≥ 3 ranked players for podium', () => {
    expect(tournamentFeatureKeys({ ...closed, status: 'offen' }, entries, parts, 'a')).toEqual([])
    expect(tournamentFeatureKeys(closed, [entry('a', '1', 30, 'review')], parts, 'a')).toEqual([])
    expect(tournamentFeatureKeys(closed, [entry('a', '1', 30), entry('b', '2', 31)], parts, 'a')).toEqual(['tournament_finished'])
    expect(tournamentFeatureKeys(closed, entries, parts, '')).toEqual([])
  })
})

describe('tiers, hints, progress and "Neu"', () => {
  it('locked badges carry a hint and progress; tiered ones point to the next tier', () => {
    const states = badgeStates([game(2026, 1, 5), game(2026, 2, 5), game(2026, 3, 5), game(2026, 4, 5)], { uses: {} })
    const months = states.find((b) => b.id === 'months')
    expect(months).toMatchObject({ level: 1, maxLevel: 3, tierName: 'Bronze', unlocked: true, tiered: true })
    expect(months.progress).toEqual([4, 6])
    expect(months.hint).toMatch(/Nächste Stufe \(Silber\): 6 Monate/)
    const locked = states.find((b) => b.id === 'use_qr_host')
    expect(locked.unlocked).toBe(false)
    expect(locked.hint).toMatch(/Gemeinsames Spiel/)
    const gold = badgeStates(Array.from({ length: 12 }, (_, i) => game(2026, i + 1, 5)), { uses: {} }).find((b) => b.id === 'months')
    expect(gold.level).toBe(3)
    expect(gold.progress).toBeNull()
  })

  it('"Neu" = level above what was seen; unknown seen map shows nothing as new', () => {
    const games = [game(2026, 1, 5, 7)]
    expect(badgeStates(games, { uses: {} }).some((b) => b.isNew)).toBe(false)
    const fresh = badgeStates(games, { uses: {} }, { seen: {} })
    expect(fresh.filter((b) => b.isNew).map((b) => b.id)).toEqual(['first_round'])
    const seen = badgeStates(games, { uses: {} }, { seen: { first_round: 1 } })
    expect(seen.some((b) => b.isNew)).toBe(false)
  })

  it('legacyBaseline keeps old unlocks silent; only new badges are announced', () => {
    const games = [game(2026, 1, 5, 1)] // 18 aces: legacy badges + new ones (no_five, ...)
    const base = legacyBaseline(games, { uses: {} })
    expect(Object.keys(base).every((id) => LEGACY_IDS.includes(id))).toBe(true)
    expect(base.first_round).toBe(1)
    const pending = pendingAnnouncements(games, { uses: {} }, base).map((b) => b.id)
    expect(pending).toContain('no_five')
    expect(pending).not.toContain('first_round')
    expect(pendingAnnouncements(games, { uses: {} }, badgeLevels(games, { uses: {} }))).toEqual([])
  })

  it('diffAfterSave reports new badges, tier-ups and keeps its old fields', () => {
    const prev = [1, 2].map((m) => game(2026, m, 5))
    const next = game(2026, 3, 5)
    const diff = diffAfterSave(prev, next, { uses: {} })
    expect(diff.newBadges.map((b) => b.id)).toContain('months')
    expect(diff.newBadges.find((b) => b.id === 'months')).toMatchObject({ level: 1, tierName: 'Bronze', tiered: true })
    expect(diff.firstRound).toBe(false)
    const first = diffAfterSave([], game(2026, 1, 5), { uses: {} })
    expect(first.firstRound).toBe(true)
    expect(first.newBadges.map((b) => b.id)).toContain('first_round')
    // works without a context argument (old call sites)
    expect(diffAfterSave([], game(2026, 1, 5)).newBadges.length).toBeGreaterThan(0)
  })

  it('legacy badges keep their behaviour', () => {
    expect(on([game(2026, 1, 1, 2)], 'under_40')).toBe(true) // 36
    expect(on([game(2026, 1, 1, 2)], 'under_35')).toBe(false)
    expect(on([game(2026, 1, 1, 1)], 'under_30')).toBe(true)
    expect(on([game(2026, 1, 1, 3)], 'steady')).toBe(true)
    expect(on([game(2026, 1, 1, 6)], 'no_seven')).toBe(true)
    expect(on([game(2026, 1, 1, 7)], 'no_seven')).toBe(false)
    expect(on([total(40, 2026, 1, 1), total(38, 2026, 1, 2)], 'new_best')).toBe(true)
    expect(BADGES.filter((b) => LEGACY_IDS.includes(b.id))).toHaveLength(13)
  })
})

describe('feature-use helpers', () => {
  it('sanitizeUses keeps only known keys with positive numbers (also Firestore timestamps)', () => {
    expect(
      sanitizeUses({ share_image: 5, bogus: 5, qr_join: -1, qr_host: 'x', club_optin: { toMillis: () => 7 } }),
    ).toEqual({ share_image: 5, club_optin: 7 })
    expect(sanitizeUses(null)).toEqual({})
  })
  it('mergeUses keeps the earliest first-use; newUses lists what still has to be written', () => {
    expect(mergeUses({ qr_join: 10, qr_host: 5 }, { qr_join: 3, share_image: 8 })).toEqual({ qr_join: 3, qr_host: 5, share_image: 8 })
    expect(newUses({ qr_join: 10 }, { qr_join: 10, share_image: 8 })).toEqual({ share_image: 8 })
    expect(newUses({}, {})).toEqual({})
  })
  it('isFeatureKey', () => {
    expect(isFeatureKey('share_image')).toBe(true)
    expect(isFeatureKey('__proto__')).toBe(false)
    expect(isFeatureKey('constructor')).toBe(false)
    expect(isFeatureKey(null)).toBe(false)
  })
})
