// Personal records & badges, computed client-side from the user's saved games plus the
// first-use map of app features (see ./features.js). Everything in here is pure.
import { HOLE_COUNT, MAX_HITS } from './constants'
import { computeStats } from './stats'
import { handicapHistory, HANDICAP_CONFIG } from './handicap'
import { FEATURES, exploreKeys } from './features'
import { practiceSessionsFromUses } from './practiceBadges'

export const CATEGORIES = [
  { id: 'leistung', label: 'Leistung', icon: '🎯' },
  { id: 'ausdauer', label: 'Ausdauer', icon: '📅' },
  { id: 'entdecker', label: 'Entdecker', icon: '🧭' },
  { id: 'gemeinschaft', label: 'Gemeinschaft', icon: '🤝' },
  { id: 'turnier', label: 'Turnier', icon: '🏆' },
]

export const TIER_NAMES = ['Bronze', 'Silber', 'Gold']

/** Context handed to every badge: first-use map of features (+ optional features override for tests). */
export const EMPTY_CTX = Object.freeze({ uses: {}, features: FEATURES })
const ctxOf = (ctx) => ({ uses: ctx?.uses || {}, features: ctx?.features || FEATURES, practiceSessions: ctx?.practiceSessions || 0 })
const used = (ctx, key) => ctx.uses[key] != null

// ---------------------------------------------------------------- helpers (games)

const sortByDate = (games) => [...games].sort((a, b) => a.date - b.date)
const completeGames = (games) => sortByDate(games).filter((g) => g.complete)
const bestTotal = (games) => {
  const c = games.filter((g) => g.complete).map((g) => g.total)
  return c.length ? Math.min(...c) : null
}
const anyGame = (games, fn) => games.some(fn)
const acesIn = (g) => g.holes.filter((h) => h === 1).length
const totalAces = (games) => games.reduce((s, g) => s + acesIn(g), 0)

const DAY_MS = 86400000
/** Day number of the local calendar day (stable across DST). */
export const dayNumber = (d) => Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY_MS)
/** Monday-based week index of the local calendar day. */
export const weekIndex = (d) => Math.floor((dayNumber(d) + 3) / 7)
const monthKey = (d) => d.getFullYear() * 12 + d.getMonth()
/** Meteorological season 0 = Winter (Dez–Feb), 1 = Frühling, 2 = Sommer, 3 = Herbst. */
export const seasonOf = (d) => Math.floor(((d.getMonth() + 1) % 12) / 3)

/** How often the personal best was improved (a first round does not count). */
export function bestImprovements(games) {
  let best = null
  let n = 0
  for (const g of completeGames(games)) {
    if (best != null && g.total < best) n++
    best = best == null ? g.total : Math.min(best, g.total)
  }
  return n
}

/**
 * Longest series of consecutive complete rounds that each beat the average of all earlier
 * complete rounds (needs at least 3 earlier rounds as a basis).
 */
export function longestFormStreak(games) {
  const list = completeGames(games)
  let sum = 0
  let run = 0
  let best = 0
  list.forEach((g, i) => {
    if (i >= 3 && g.total < sum / i) {
      run++
      best = Math.max(best, run)
    } else run = 0
    sum += g.total
  })
  return best
}

/** Ace on the hole that was your hardest so far (highest average, ≥ 5 earlier plays). */
export function hasAceOnHardestHole(games, minPlays = 5) {
  const sum = Array(HOLE_COUNT).fill(0)
  const n = Array(HOLE_COUNT).fill(0)
  for (const g of sortByDate(games)) {
    let hardest = -1
    let hardestAvg = -1
    for (let i = 0; i < HOLE_COUNT; i++) {
      if (n[i] >= minPlays && sum[i] / n[i] > hardestAvg) {
        hardestAvg = sum[i] / n[i]
        hardest = i
      }
    }
    if (hardest >= 0 && g.holes[hardest] === 1) return true
    g.holes.forEach((h, i) => {
      if (h != null) {
        sum[i] += h
        n[i]++
      }
    })
  }
  return false
}

/**
 * A complete round whose Netto (score − handicap valid BEFORE the round) is below the
 * reference score – i.e. you played better than the average of your best counted rounds.
 * Only with a non-provisional handicap (≥ 3 counted rounds before).
 */
export function beatHandicap(games) {
  const rounds = completeGames(games).map((g) => ({ id: g.id, date: g.date, score: g.total, holes: HOLE_COUNT }))
  const hist = handicapHistory(rounds)
  for (let i = 1; i < hist.length; i++) {
    const before = hist[i - 1]
    if (before.provisional) continue
    if (hist[i].score - before.handicap < HANDICAP_CONFIG.referenceScore) return true
  }
  return false
}

export const distinctMonths = (games) => new Set(games.map((g) => monthKey(g.date))).size
export const distinctSeasons = (games) => new Set(games.map((g) => seasonOf(g.date))).size
export function hasWeekendDouble(games) {
  const days = new Set(games.map((g) => dayNumber(g.date)))
  return games.some((g) => g.date.getDay() === 6 && days.has(dayNumber(g.date) + 1))
}
/** Longest series of consecutive calendar weeks with at least one saved round. */
export function longestWeekStreak(games) {
  const weeks = [...new Set(games.map((g) => weekIndex(g.date)))].sort((a, b) => a - b)
  let best = 0
  let run = 0
  weeks.forEach((w, i) => {
    run = i > 0 && w === weeks[i - 1] + 1 ? run + 1 : 1
    best = Math.max(best, run)
  })
  return best
}
export const holesPlayed = (games) => games.reduce((s, g) => s + g.holes.filter((h) => h != null).length, 0)

// ---------------------------------------------------------------- definitions

/**
 * Every badge: { id, category, icon, title, desc, hint, requires?, ... } plus ONE of
 *  - test(games, ctx) → boolean, optional progress(games, ctx) → [current, target]
 *  - tiers: { thresholds: number[] | (ctx) => number[], value(games, ctx), labels?, unit? }
 *    → level 0..3 (Bronze/Silber/Gold); progress is derived.
 * `requires`: feature keys that must be `available` – otherwise the badge is hidden.
 * `desc` = what it stands for, `hint` = how to get it (shown on locked badges).
 */
const legacy = (b) => ({ hint: `So geht's: ${b.desc}.`, ...b })

export const BADGES = [
  // ===================================================================== Leistung
  legacy({
    id: 'first_ace', category: 'leistung', icon: '🎯', title: 'Erstes Ass',
    desc: 'Ein Hole-in-One auf irgendeiner Bahn',
    hint: 'Versenke den Ball auf einer Bahn mit dem ersten Schlag.',
    test: (g) => totalAces(g) >= 1,
  }),
  legacy({
    id: 'ace_hattrick', category: 'leistung', icon: '🎩', title: 'Ass-Hattrick',
    desc: '3 Asse in einer Runde',
    hint: 'Spiele in einer einzigen Runde drei Asse.',
    test: (g) => anyGame(g, (x) => acesIn(x) >= 3),
    progress: (g) => [Math.min(3, Math.max(0, ...g.map(acesIn))), 3],
  }),
  legacy({
    id: 'aces_25', category: 'leistung', icon: '💫', title: 'Ass-Sammler',
    desc: '25 Asse insgesamt',
    hint: 'Sammle über alle Runden 25 Asse.',
    test: (g) => totalAces(g) >= 25,
    progress: (g) => [Math.min(totalAces(g), 25), 25],
  }),
  legacy({
    id: 'under_40', category: 'leistung', icon: '🌱', title: 'Unter 40',
    desc: 'Eine komplette Runde unter 40 Schlägen',
    hint: 'Spiele alle 18 Bahnen mit weniger als 40 Schlägen.',
    test: (g) => (bestTotal(g) ?? 99) < 40,
  }),
  legacy({
    id: 'under_35', category: 'leistung', icon: '🔥', title: 'Unter 35',
    desc: 'Eine komplette Runde unter 35 Schlägen',
    hint: 'Spiele alle 18 Bahnen mit weniger als 35 Schlägen.',
    test: (g) => (bestTotal(g) ?? 99) < 35,
  }),
  legacy({
    id: 'under_30', category: 'leistung', icon: '👑', title: 'Unter 30',
    desc: 'Eine komplette Runde unter 30 Schlägen',
    hint: 'Spiele alle 18 Bahnen mit weniger als 30 Schlägen.',
    test: (g) => (bestTotal(g) ?? 99) < 30,
  }),
  legacy({
    id: 'no_seven', category: 'leistung', icon: '🛡️', title: 'Ohne Siebner',
    desc: `18 Bahnen ohne eine ${MAX_HITS}`,
    hint: `Spiele eine komplette Runde, ohne auf einer Bahn ${MAX_HITS} Schläge zu brauchen.`,
    test: (g) => anyGame(g, (x) => x.complete && x.holes.every((h) => h != null && h < MAX_HITS)),
  }),
  {
    id: 'no_five', category: 'leistung', icon: '🧱', title: 'Ohne Fünfer',
    desc: '18 Bahnen mit höchstens 4 Schlägen',
    hint: 'Spiele eine komplette Runde, in der keine Bahn mehr als 4 Schläge braucht.',
    test: (g) => anyGame(g, (x) => x.complete && x.holes.every((h) => h != null && h <= 4)),
  },
  legacy({
    id: 'steady', category: 'leistung', icon: '🧘', title: 'Ruhige Hand',
    desc: '18 Bahnen mit höchstens 3 Schlägen',
    hint: 'Spiele eine komplette Runde, in der keine Bahn mehr als 3 Schläge braucht.',
    test: (g) => anyGame(g, (x) => x.complete && x.holes.every((h) => h != null && h <= 3)),
  }),
  legacy({
    id: 'new_best', category: 'leistung', icon: '🚀', title: 'Rekordjäger',
    desc: 'Den eigenen Bestwert verbessert',
    hint: 'Spiele eine Runde, die besser ist als alle deine bisherigen.',
    test: (g) => bestImprovements(g) >= 1,
  }),
  {
    id: 'improving', category: 'leistung', icon: '📈', title: 'Immer besser',
    desc: 'Den persönlichen Bestwert mehrfach verbessert',
    hint: 'Schlage deinen eigenen Bestwert immer wieder – Bronze ab 3 Verbesserungen.',
    tiers: { thresholds: [3, 5, 8], value: (g) => bestImprovements(g), unit: 'Bestwert-Verbesserungen' },
  },
  {
    id: 'form_streak', category: 'leistung', icon: '🌡️', title: 'Formkurve',
    desc: '3 Runden in Folge besser als dein bisheriger Schnitt',
    hint: 'Spiele dreimal hintereinander besser als der Schnitt aller früheren Runden (ab der 4. Runde).',
    test: (g) => longestFormStreak(g) >= 3,
    progress: (g) => [Math.min(3, longestFormStreak(g)), 3],
  },
  {
    id: 'hardest_hole_ace', category: 'leistung', icon: '🗝️', title: 'Angstgegner bezwungen',
    desc: 'Ass auf deiner schwierigsten Bahn',
    hint: 'Lande ein Ass auf der Bahn, auf der du im Schnitt am meisten Schläge brauchst (mind. 5 Mal gespielt).',
    test: (g) => hasAceOnHardestHole(g),
  },
  {
    id: 'beat_handicap', category: 'leistung', icon: '⚖️', title: 'Besser als dein Handicap',
    desc: 'Eine Runde mit Netto unter dem Standard (36)',
    hint: 'Spiele eine Runde, die netto unter 36 liegt, also besser als der Schnitt deiner besten Runden. Das Handicap braucht dafür mindestens 3 gespielte Runden.',
    test: (g) => beatHandicap(g),
  },

  {
    id: 'all_holes_ace', category: 'leistung', icon: '🌟', title: 'Bahn-Meister',
    desc: 'Auf 9 verschiedenen Bahnen ein Ass',
    hint: 'Spiele auf 9 verschiedenen Bahnen mindestens einmal ein Ass.',
    test: (g) => computeStats(g).holeBest.filter((h) => h === 1).length >= 9,
    progress: (g) => [Math.min(9, computeStats(g).holeBest.filter((h) => h === 1).length), 9],
  },

  // ===================================================================== Ausdauer
  legacy({
    id: 'first_round', category: 'ausdauer', icon: '⛳', title: 'Erste Runde',
    desc: 'Erste Runde gespeichert',
    hint: 'Logge dich ein und speichere nach dem Spiel dein Resultat.',
    test: (g) => g.length >= 1,
    progress: (g) => [Math.min(g.length, 1), 1],
  }),
  legacy({
    id: 'rounds_10', category: 'ausdauer', icon: '🏅', title: 'Stammgast',
    desc: '10 Runden gespeichert',
    hint: 'Speichere 10 Runden.',
    test: (g) => g.length >= 10,
    progress: (g) => [Math.min(g.length, 10), 10],
  }),
  legacy({
    id: 'rounds_50', category: 'ausdauer', icon: '🏆', title: 'Waldau-Legende',
    desc: '50 Runden gespeichert',
    hint: 'Speichere 50 Runden.',
    test: (g) => g.length >= 50,
    progress: (g) => [Math.min(g.length, 50), 50],
  }),
  {
    id: 'months', category: 'ausdauer', icon: '🗓️', title: 'Monats-Stammgast',
    desc: 'In verschiedenen Monaten gespielt',
    hint: 'Spiele in 3, 6 und 12 verschiedenen Monaten (Bronze, Silber, Gold).',
    tiers: { thresholds: [3, 6, 12], value: (g) => distinctMonths(g), unit: 'Monate' },
  },
  {
    id: 'weekend_double', category: 'ausdauer', icon: '🌅', title: 'Wochenend-Doppel',
    desc: 'Am Samstag und am Sonntag desselben Wochenendes gespielt',
    hint: 'Speichere an einem Samstag und am Sonntag danach je eine Runde.',
    test: (g) => hasWeekendDouble(g),
  },
  {
    id: 'four_seasons', category: 'ausdauer', icon: '🍂', title: 'Vier Jahreszeiten',
    desc: 'In Winter, Frühling, Sommer und Herbst gespielt',
    hint: 'Spiele in allen vier Jahreszeiten mindestens einmal (Winter Dez–Feb, Frühling Mär–Mai, Sommer Jun–Aug, Herbst Sep–Nov).',
    test: (g) => distinctSeasons(g) >= 4,
    progress: (g) => [distinctSeasons(g), 4],
  },
  {
    id: 'week_streak', category: 'ausdauer', icon: '🔗', title: 'Dranbleiber',
    desc: 'Wochen in Folge gespielt',
    hint: 'Spiele jede Woche mindestens einmal: 2, 4 und 8 Wochen in Folge (Bronze, Silber, Gold).',
    tiers: { thresholds: [2, 4, 8], value: (g) => longestWeekStreak(g), unit: 'Wochen in Folge' },
  },
  {
    id: 'holes_played', category: 'ausdauer', icon: '🕳️', title: 'Bahnen-Marathon',
    desc: 'Bahnen gespielt',
    hint: 'Spiele insgesamt 200, 500 und 1000 Bahnen (Bronze, Silber, Gold).',
    tiers: { thresholds: [200, 500, 1000], value: (g) => holesPlayed(g), unit: 'Bahnen' },
  },

  // ===================================================================== Entdecker
  featureBadge('qr_host', '📲', 'Gastgeber', 'Ein Gemeinsames Spiel (QR) gestartet',
    'Starte beim Spielerfassen ein Gemeinsames Spiel und lass andere per QR-Code mitspielen.'),
  featureBadge('qr_join', '🔗', 'Mitspieler', 'Einem Gemeinsamen Spiel beigetreten',
    'Tritt einem Gemeinsamen Spiel per QR-Code oder Link bei.'),
  featureBadge('share_image', '🖼️', 'Ins Rampenlicht', 'Ein Ergebnis als Bild geteilt',
    'Tippe in der Rangliste auf «Ergebnis teilen» und speichere oder teile das Bild.'),
  featureBadge('handicap_view', '🧮', 'Handicap-Kenner', 'Die Handicap-Erklärung geöffnet',
    'Öffne in der Statistik die Handicap-Karte und lies, wie dein Handicap berechnet wird.'),
  featureBadge('club_optin', '🏡', 'Im Klub dabei', 'Bei der Klub-Rangliste mitgemacht',
    'Schalte unter Statistik → Klub die Klub-Rangliste für dich ein.'),
  featureBadge('club_compare', '⚔️', 'Klub-Vergleich', 'Dich mit dem Klub verglichen',
    'Öffne unter Statistik den Tab «Klub» und vergleiche dich mit den anderen.'),
  featureBadge('email_verified', '✅', 'Bestätigt', 'E-Mail-Adresse bestätigt',
    'Klicke auf den Link in der Bestätigungsmail (Mein Konto → E-Mail bestätigen).'),
  featureBadge('profile_complete', '🪪', 'Profil-Profi', 'Profil vollständig ausgefüllt',
    'Trage Vor- und Nachnamen ein, bestätige deine E-Mail und wähle einen Anzeigenamen für die Klub-Rangliste.'),
  featureBadge('tournament_registered', '🎟️', 'Am Start', 'Für ein Klubturnier angemeldet',
    'Öffne ein Turnier und tippe auf «Teilnehmen».'),
  featureBadge('live_view', '📺', 'Grossbild-Fan', 'Die Live-Rangliste eines Turniers geöffnet',
    'Öffne bei einem Turnier die Live-Rangliste (Grossbild).'),
  featureBadge('season_view', '📆', 'Saison-Blick', 'Die Jahreswertung angeschaut',
    'Öffne die Saison- und Jahreswertung des Klubs.'),
  featureBadge('hole_info', '🗺️', 'Bahn-Kenner', 'Infos zu einer Bahn geöffnet',
    'Öffne beim Zählen oder in der Statistik die Infos zu einer Bahn.'),
  featureBadge('pwa_installed', '📱', 'App-Fan', 'Die App auf dem Handy installiert',
    'Installiere die App auf deinem Homescreen (Browser-Menü → «Zum Startbildschirm»).'),
  featureBadge('head_to_head', '🥊', 'Kopf an Kopf', 'Einen Direktvergleich mit einem Klubmitglied geöffnet',
    'Tippe unter Statistik → Klub bei einem Mitglied auf «Vergleichen» und miss dich Bahn für Bahn.'),
  featureBadge('practice', '🏋️', 'Trainings-Fan', 'Den Trainingsmodus genutzt',
    'Öffne den Trainingsmodus auf der Startseite und übe einzelne Bahnen.'),
  {
    id: 'explorer', category: 'entdecker', icon: '🧭', title: 'Entdecker',
    desc: 'Funktionen der App ausprobiert',
    hint: 'Probiere die Funktionen der App aus: Die Abzeichen der Kategorie «Entdecker» zeigen dir, welche.',
    tiers: {
      thresholds: (ctx) => {
        const n = exploreKeys(ctx.features).length
        return [Math.ceil(n * 0.35), Math.ceil(n * 0.7), n]
      },
      value: (g, ctx) => exploreKeys(ctx.features).filter((k) => used(ctx, k)).length,
      unit: 'Funktionen',
      labels: ['Neugierig', 'Erfahren', 'Alles ausprobiert'],
    },
  },

  // ---- Trainingsmodus (feature/practice): local practice sessions, milestones in featureUse ----
  {
    id: 'practice_sessions', category: 'ausdauer', icon: '🏋️', title: 'Trainingsfleiss',
    desc: 'Trainings im Trainingsmodus abgeschlossen',
    hint: 'Übe im Trainingsmodus (Startseite → Training): Bronze ab 1 Training, Silber ab 10, Gold ab 50.',
    requires: ['practice'],
    tiers: {
      thresholds: [1, 10, 50],
      value: (g, ctx) => Math.max(practiceSessionsFromUses(ctx.uses), Number(ctx.practiceSessions) || 0),
      unit: 'Trainings',
    },
  },

  // ===================================================================== Gemeinschaft
  {
    id: 'group_game', category: 'gemeinschaft', icon: '👥', title: 'Zusammen spielt sich’s besser',
    desc: 'Eine Runde mit mindestens 2 Spielern beendet',
    hint: 'Spiele eine komplette Runde mit mindestens einer weiteren Person und öffne die Rangliste.',
    featureKey: 'group_game',
    test: (g, ctx) => used(ctx, 'group_game'),
  },
  {
    id: 'qr_crowd', category: 'gemeinschaft', icon: '📡', title: 'Volle Bahn',
    desc: 'Gemeinsames Spiel mit mindestens 3 Geräten',
    hint: 'Spiele ein Gemeinsames Spiel (QR), bei dem sich mindestens 3 Geräte beteiligen.',
    featureKey: 'qr_crowd',
    test: (g, ctx) => used(ctx, 'qr_crowd'),
  },
  {
    id: 'club_rank', category: 'gemeinschaft', icon: '🥇', title: 'Klub-Spitze',
    desc: 'Vorne in der Klub-Rangliste (Ø Schläge)',
    hint: 'Mache bei der Klub-Rangliste mit und kämpfe dich nach vorne: Bronze Top 3, Silber Platz 1–2, Gold Platz 1 (mind. 3 Teilnehmer).',
    tiers: {
      thresholds: [1, 2, 3],
      value: (g, ctx) => (used(ctx, 'club_first') ? 3 : used(ctx, 'club_top2') ? 2 : used(ctx, 'club_top3') ? 1 : 0),
      labels: ['Top 3', 'Platz 1–2', 'Platz 1'],
    },
  },

  // ===================================================================== Turnier
  {
    id: 'tournament_finished', category: 'turnier', icon: '🏁', title: 'Im Ziel',
    desc: 'Ein Turnier mit gewerteter Runde beendet',
    hint: 'Reiche in einem Turnier eine Runde ein, die der Zähler bestätigt, und öffne es nach dem Abschluss.',
    featureKey: 'tournament_finished',
    test: (g, ctx) => used(ctx, 'tournament_finished'),
  },
  {
    id: 'marker_confirmed', category: 'turnier', icon: '🤝', title: 'Fairer Zähler',
    desc: 'Die Runde eines anderen als Zähler bestätigt',
    hint: 'Werde bei einem Turnier als Zähler genannt und bestätige oder prüfe die Runde eines Mitspielers.',
    featureKey: 'marker_confirmed',
    test: (g, ctx) => used(ctx, 'marker_confirmed'),
  },
  {
    id: 'tournament_podium', category: 'turnier', icon: '🥉', title: 'Aufs Podest',
    desc: 'Ein Turnier auf Platz 1–3 beendet',
    hint: 'Beende ein Turnier mit mindestens 3 Teilnehmenden unter den ersten drei.',
    featureKey: 'tournament_podium',
    test: (g, ctx) => used(ctx, 'tournament_podium'),
  },
  {
    id: 'tournament_win', category: 'turnier', icon: '🎖️', title: 'Turniersieger',
    desc: 'Ein Turnier gewonnen',
    hint: 'Gewinne ein Klubturnier mit mindestens 3 Teilnehmenden.',
    featureKey: 'tournament_win',
    test: (g, ctx) => used(ctx, 'tournament_win'),
  },
].map((b) => ({ requires: [], ...b }))

/** Badge for "used feature X at least once". Hidden until the feature is available. */
function featureBadge(key, icon, title, desc, hint) {
  return {
    id: `use_${key}`, category: 'entdecker', icon, title, desc, hint,
    featureKey: key, requires: [key],
    test: (g, ctx) => used(ctx, key),
  }
}

export const LEGACY_IDS = [
  'first_round', 'first_ace', 'ace_hattrick', 'under_40', 'under_35', 'under_30', 'no_seven',
  'steady', 'rounds_10', 'aces_25', 'rounds_50', 'new_best', 'all_holes_ace',
]

// ---------------------------------------------------------------- evaluation

const isVisible = (b, ctx) => b.requires.every((k) => ctx.features[k]?.available)

function thresholdsOf(b, ctx) {
  const t = b.tiers.thresholds
  return typeof t === 'function' ? t(ctx) : t
}
export const maxLevelOf = (b, ctx) => (b.tiers ? thresholdsOf(b, ctx).length : 1)

/** Current level: 0 = locked, 1..3 = tier (Bronze…Gold); plain badges only have 0 or 1. */
export function levelOf(b, games, ctx) {
  if (b.tiers) {
    const v = b.tiers.value(games, ctx)
    return thresholdsOf(b, ctx).filter((t) => t > 0 && v >= t).length
  }
  return b.test(games, ctx) ? 1 : 0
}

/** [current, target] towards the next level, or null. */
export function progressOf(b, games, ctx, level = levelOf(b, games, ctx)) {
  if (b.tiers) {
    const th = thresholdsOf(b, ctx)
    if (level >= th.length) return null
    return [Math.min(b.tiers.value(games, ctx), th[level]), th[level]]
  }
  return level === 0 && b.progress ? b.progress(games, ctx) : null
}

function visibleBadges(ctx) {
  return BADGES.filter((b) => isVisible(b, ctx))
}

/** Map id → level for all visible badges. */
export function badgeLevels(games, ctxIn) {
  const ctx = ctxOf(ctxIn)
  const out = {}
  for (const b of visibleBadges(ctx)) out[b.id] = levelOf(b, games, ctx)
  return out
}

export function unlockedIds(games, ctx) {
  return new Set(Object.entries(badgeLevels(games, ctx)).filter(([, l]) => l > 0).map(([id]) => id))
}

/** The levels the legacy badges had – baseline so existing users are not flooded with old news. */
export function legacyBaseline(games, ctx) {
  const lv = badgeLevels(games, ctx)
  const out = {}
  for (const id of LEGACY_IDS) if (lv[id] > 0) out[id] = lv[id]
  return out
}

const tierLabel = (b, level) => {
  if (!b.tiers) return ''
  return b.tiers.labels?.[level - 1] || TIER_NAMES[level - 1] || ''
}

function tierHint(b, level, ctx) {
  if (!b.tiers) return b.hint
  const th = thresholdsOf(b, ctx)
  if (level >= th.length) return b.desc
  const next = th[level]
  const unit = b.tiers.unit ? ` ${b.tiers.unit}` : ''
  const nextName = b.tiers.labels?.[level] || TIER_NAMES[level]
  return level === 0 ? b.hint : `Nächste Stufe (${nextName}): ${next}${unit}.`
}

/**
 * Badge list for the grid. `meta.seen` = { [id]: level } the user has already looked at;
 * everything above that is "new".
 */
export function badgeStates(games, ctxIn, meta = {}) {
  const ctx = ctxOf(ctxIn)
  const seen = meta.seen || null
  return visibleBadges(ctx).map((b) => {
    const level = levelOf(b, games, ctx)
    const max = maxLevelOf(b, ctx)
    return {
      id: b.id,
      category: b.category,
      icon: b.icon,
      title: b.title,
      desc: b.desc,
      hint: level === 0 || b.tiers ? tierHint(b, level, ctx) : '',
      unlocked: level > 0,
      level,
      maxLevel: max,
      tiered: Boolean(b.tiers),
      tierName: level > 0 ? tierLabel(b, level) : '',
      progress: progressOf(b, games, ctx, level),
      isNew: seen ? level > (seen[b.id] || 0) : false,
    }
  })
}

/**
 * What changed by adding `newGame` to `previous` games:
 * new badges (or tier-ups), a new personal best round and new per-hole records.
 */
export function diffAfterSave(previous, newGame, ctx) {
  const after = [...previous, newGame]
  const before = badgeLevels(previous, ctx)
  const now = badgeLevels(after, ctx)
  const c = ctxOf(ctx)
  const newBadges = visibleBadges(c)
    .filter((b) => now[b.id] > (before[b.id] || 0))
    .map((b) => toAnnouncement(b, now[b.id]))
  const prevBest = bestTotal(previous)
  const newBest = newGame.complete && (prevBest == null || newGame.total < prevBest)
  const prevHoleBest = computeStats(previous).holeBest
  const holeRecords = []
  for (let i = 0; i < HOLE_COUNT; i++) {
    const h = newGame.holes[i]
    if (h != null && prevHoleBest[i] != null && h < prevHoleBest[i]) holeRecords.push(i + 1)
  }
  return {
    newBadges,
    newBest: Boolean(newBest && previous.length),
    firstRound: previous.length === 0,
    prevBest,
    holeRecords,
  }
}

/** Compact object for toasts / the unlock sheet. */
export function toAnnouncement(b, level) {
  return {
    id: b.id,
    icon: b.icon,
    title: b.title,
    desc: b.desc,
    level,
    tiered: Boolean(b.tiers),
    tierName: tierLabel(b, level),
  }
}

/**
 * Badges whose level is higher than what was announced before: [{id, icon, title, …, level}].
 * `announced` = { [id]: level }.
 */
export function pendingAnnouncements(games, ctxIn, announced) {
  const ctx = ctxOf(ctxIn)
  const levels = badgeLevels(games, ctx)
  return visibleBadges(ctx)
    .filter((b) => levels[b.id] > (announced?.[b.id] || 0))
    .map((b) => toAnnouncement(b, levels[b.id]))
}
