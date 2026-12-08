// Personal records & badges, computed from the user's saved games (client-side only).
import { HOLE_COUNT, MAX_HITS } from './constants'
import { computeStats } from './stats'

const bestTotal = (games) => {
  const c = games.filter((g) => g.complete).map((g) => g.total)
  return c.length ? Math.min(...c) : null
}
const anyGame = (games, fn) => games.some(fn)
const acesIn = (g) => g.holes.filter((h) => h === 1).length
const totalAces = (games) => games.reduce((s, g) => s + acesIn(g), 0)

/**
 * Badge definitions. `test(games)` gets all saved games (sorted by date ascending).
 * `progress(games)` (optional) returns [current, target] for locked badges.
 */
export const BADGES = [
  {
    id: 'first_round',
    icon: '⛳',
    title: 'Erste Runde',
    desc: 'Erste Runde gespeichert',
    test: (g) => g.length >= 1,
    progress: (g) => [Math.min(g.length, 1), 1],
  },
  {
    id: 'first_ace',
    icon: '🎯',
    title: 'Erstes Ass',
    desc: 'Ein Hole-in-One auf irgendeiner Bahn',
    test: (g) => totalAces(g) >= 1,
  },
  {
    id: 'ace_hattrick',
    icon: '🎩',
    title: 'Ass-Hattrick',
    desc: '3 Asse in einer Runde',
    test: (g) => anyGame(g, (x) => acesIn(x) >= 3),
    progress: (g) => [Math.min(3, Math.max(0, ...g.map(acesIn))), 3],
  },
  {
    id: 'aces_25',
    icon: '💫',
    title: 'Ass-Sammler',
    desc: '25 Asse insgesamt',
    test: (g) => totalAces(g) >= 25,
    progress: (g) => [Math.min(totalAces(g), 25), 25],
  },
  {
    id: 'under_40',
    icon: '🌱',
    title: 'Unter 40',
    desc: 'Eine komplette Runde unter 40 Schlägen',
    test: (g) => (bestTotal(g) ?? 99) < 40,
  },
  {
    id: 'under_35',
    icon: '🔥',
    title: 'Unter 35',
    desc: 'Eine komplette Runde unter 35 Schlägen',
    test: (g) => (bestTotal(g) ?? 99) < 35,
  },
  {
    id: 'under_30',
    icon: '👑',
    title: 'Unter 30',
    desc: 'Eine komplette Runde unter 30 Schlägen',
    test: (g) => (bestTotal(g) ?? 99) < 30,
  },
  {
    id: 'no_seven',
    icon: '🛡️',
    title: 'Ohne Siebner',
    desc: `18 Bahnen ohne eine ${MAX_HITS}`,
    test: (g) => anyGame(g, (x) => x.complete && x.holes.every((h) => h != null && h < MAX_HITS)),
  },
  {
    id: 'steady',
    icon: '🧘',
    title: 'Ruhige Hand',
    desc: '18 Bahnen mit höchstens 3 Schlägen',
    test: (g) => anyGame(g, (x) => x.complete && x.holes.every((h) => h != null && h <= 3)),
  },
  {
    id: 'rounds_10',
    icon: '🏅',
    title: 'Stammgast',
    desc: '10 Runden gespeichert',
    test: (g) => g.length >= 10,
    progress: (g) => [Math.min(g.length, 10), 10],
  },
  {
    id: 'rounds_50',
    icon: '🏆',
    title: 'Waldau-Legende',
    desc: '50 Runden gespeichert',
    test: (g) => g.length >= 50,
    progress: (g) => [Math.min(g.length, 50), 50],
  },
  {
    id: 'new_best',
    icon: '🚀',
    title: 'Rekordjäger',
    desc: 'Den eigenen Bestwert verbessert',
    test: (g) => {
      let best = null
      for (const x of g) {
        if (!x.complete) continue
        if (best != null && x.total < best) return true
        best = best == null ? x.total : Math.min(best, x.total)
      }
      return false
    },
  },
  {
    id: 'all_holes_ace',
    icon: '🌟',
    title: 'Bahn-Meister',
    desc: 'Auf 9 verschiedenen Bahnen ein Ass',
    test: (g) => computeStats(g).holeBest.filter((h) => h === 1).length >= 9,
    progress: (g) => [Math.min(9, computeStats(g).holeBest.filter((h) => h === 1).length), 9],
  },
]

export function unlockedIds(games) {
  return new Set(BADGES.filter((b) => b.test(games)).map((b) => b.id))
}

/** Badge list with unlocked state (+ progress) for the grid. */
export function badgeStates(games) {
  const unlocked = unlockedIds(games)
  return BADGES.map((b) => ({
    id: b.id,
    icon: b.icon,
    title: b.title,
    desc: b.desc,
    unlocked: unlocked.has(b.id),
    progress: !unlocked.has(b.id) && b.progress ? b.progress(games) : null,
  }))
}

/**
 * What changed by adding `newGame` to `previous` games:
 * new badges, a new personal best round and new per-hole records.
 */
export function diffAfterSave(previous, newGame) {
  const after = [...previous, newGame]
  const before = unlockedIds(previous)
  const newBadges = BADGES.filter((b) => !before.has(b.id) && b.test(after))
  const prevBest = bestTotal(previous)
  const newBest = newGame.complete && (prevBest == null || newGame.total < prevBest)
  const prevHoleBest = computeStats(previous).holeBest
  const holeRecords = []
  for (let i = 0; i < HOLE_COUNT; i++) {
    const h = newGame.holes[i]
    if (h != null && prevHoleBest[i] != null && h < prevHoleBest[i]) holeRecords.push(i + 1)
  }
  return {
    newBadges: newBadges.map((b) => ({ id: b.id, icon: b.icon, title: b.title, desc: b.desc })),
    newBest: Boolean(newBest && previous.length),
    firstRound: previous.length === 0,
    prevBest,
    holeRecords,
  }
}
