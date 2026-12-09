// Admin side of the anonymous usage statistics: reads usageStats/{YYYY-MM-DD} (admins only, see rules).
import { mergeDayDocs, rangeDays } from './usageCore'

/** Loads the day documents of a range ('7d' | '30d' | '12m'). Returns { docs: {day: data}, days: [dayKey] }. */
export async function loadUsageDocs(range, today = new Date()) {
  const keys = rangeDays(range, today)
  const [{ db }, { collection, documentId, getDocs, query, where }] = await Promise.all([
    import('./firebaseDb'),
    import('firebase/firestore'),
  ])
  const snap = await getDocs(
    query(
      collection(db, 'usageStats'),
      where(documentId(), '>=', keys[0]),
      // '~' sorts after the '_f' / '_v' suffixes of the last day
      where(documentId(), '<=', `${keys[keys.length - 1]}~`),
    ),
  )
  const docs = {}
  snap.forEach((d) => {
    docs[d.id] = d.data()
  })
  return { docs: mergeDayDocs(docs), days: keys }
}

/** Short German labels for the page-view ranking. */
export const VIEW_LABELS = Object.freeze({
  start: 'Startseite',
  setup: 'Spiel einrichten',
  play: 'Spielen',
  ranking: 'Rangliste (Runde)',
  statistik: 'Statistik',
  turniere: 'Turniere',
  turnier: 'Turnier-Detail',
  'turnier-live': 'Live-Rangliste',
  vergleich: 'Direktvergleich',
  training: 'Training',
  bahnen: 'Bahn-Infos',
  join: 'Gemeinsames Spiel beitreten',
  'live-play': 'Gemeinsames Spiel',
  'live-ranking': 'Gemeinsame Rangliste',
  gameinfo: 'Reglement',
  datenschutz: 'Datenschutz',
  login: 'Anmelden',
  signup: 'Registrieren',
  'password-reset': 'Passwort vergessen',
  account: 'Mein Konto',
  'gast-hinweis': 'Anmelde-Hinweis (Gast)',
  gesperrt: 'Konto gesperrt',
})
