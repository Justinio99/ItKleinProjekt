// Member management (admin). Pure helpers: building rows, search/filter, sorting and CSV export.
// No Firebase imports here, so everything is unit-testable (tests/members.test.js).
// Firestore access lives in lib/membersDb.js.

import { membershipState } from './memberClaims'

/** "Vorname Nachname" or a friendly fallback. */
export function memberName(u) {
  return [u?.firstname, u?.lastname].filter(Boolean).join(' ').trim() || 'Ohne Namen'
}

/** Role of a row as shown in the UI: 'admin' | 'turnierleiter' | 'mitglied'. */
export function rowRole(row) {
  return row.role === 'admin' || row.role === 'turnierleiter' ? row.role : 'mitglied'
}

/**
 * Joins the four collections into one row per account.
 * Input arrays hold `{ id, data }`; timestamps must already be milliseconds (or null).
 *   users      users/{uid}
 *   roles      roles/{uid}
 *   locks      locks/{uid}
 *   stats      publicStats/{uid} (only members who opted into the club ranking)
 *   claims     memberClaims/{uid} (club membership confirmation; empty while the rules do not know it)
 */
export function buildMemberRows({ users = [], roles = [], locks = [], stats = [], claims = [] }) {
  const byUid = new Map()
  const ensure = (uid) => {
    if (!byUid.has(uid)) {
      byUid.set(uid, {
        uid,
        name: 'Unbekannt (kein Profil)',
        firstname: '',
        lastname: '',
        email: '',
        hasProfile: false,
        isClubMember: false, // the person's own declaration
        clubStatus: 'none', // effective: 'none' | 'confirmed' | 'pending' | 'rejected' (see lib/memberClaims.js)
        claim: null,
        clubOptIn: false,
        role: null,
        locked: false,
        lockReason: '',
        lockedAt: null,
        lockedBy: '',
        authDisabled: false, // set by the Cloud Function: the Auth account is disabled too (no login)
        rounds: null,
        avg: null,
        best: null,
        aces: null,
        lastGameAt: null,
      })
    }
    return byUid.get(uid)
  }
  for (const { id, data: u } of users) {
    const r = ensure(id)
    r.hasProfile = true
    r.firstname = u.firstname || ''
    r.lastname = u.lastname || ''
    r.name = memberName(u)
    r.email = typeof u.email === 'string' ? u.email : ''
    r.isClubMember = Boolean(u.isClubMember)
    r.clubOptIn = Boolean(u.clubOptIn)
  }
  for (const { id, data: d } of roles) {
    const r = ensure(id)
    r.role = d.role === 'admin' || d.role === 'turnierleiter' ? d.role : null
  }
  for (const { id, data: d } of locks) {
    const r = ensure(id)
    r.locked = true
    r.lockReason = d.reason || ''
    r.lockedAt = d.lockedAt ?? null
    r.lockedBy = d.lockedBy || ''
    r.authDisabled = d.authDisabled === true
  }
  for (const { id, data: d } of claims) {
    const r = ensure(id)
    r.claim = { status: d.status, confirmedByName: d.confirmedByName || '', confirmedAt: d.confirmedAt ?? null, rejectedByName: d.rejectedByName || '', rejectedAt: d.rejectedAt ?? null, createdAt: d.createdAt ?? null }
  }
  for (const r of byUid.values()) r.clubStatus = membershipState(r.isClubMember, r.claim)
  for (const { id, data: d } of stats) {
    const r = ensure(id)
    r.rounds = Number.isFinite(d.rounds) ? d.rounds : null
    r.avg = Number.isFinite(d.avg) ? d.avg : null
    r.best = Number.isFinite(d.best) ? d.best : null
    r.aces = Number.isFinite(d.aces) ? d.aces : null
    r.lastGameAt = d.updatedAt ?? null
  }
  return [...byUid.values()]
}

const ROLE_ORDER = { admin: 0, turnierleiter: 1, mitglied: 2 }

/** Admins first, then Turnierleiter, then by name (Swiss German collation). */
export function sortMembers(rows) {
  return [...rows].sort(
    (a, b) =>
      ROLE_ORDER[rowRole(a)] - ROLE_ORDER[rowRole(b)] ||
      a.name.localeCompare(b.name, 'de-CH', { sensitivity: 'base' }) ||
      a.uid.localeCompare(b.uid),
  )
}

export const EMPTY_FILTERS = Object.freeze({ q: '', role: 'all', club: 'all', locked: 'all' })

/**
 * Search + filters.
 *   q       substring of name or e-mail (case-insensitive) or the start of the UID
 *   role    'all' | 'admin' | 'turnierleiter' | 'mitglied'
 *   club    'all' | 'yes' | 'pending' | 'no'   (yes = confirmed member, pending = unconfirmed / rejected claim)
 *   locked  'all' | 'yes' | 'no'
 */
export function filterMembers(rows, filters = {}) {
  const f = { ...EMPTY_FILTERS, ...filters }
  const q = String(f.q || '').trim().toLowerCase()
  return rows.filter((r) => {
    if (q) {
      const hit =
        r.name.toLowerCase().includes(q) ||
        (r.email && r.email.toLowerCase().includes(q)) ||
        r.uid.toLowerCase().startsWith(q)
      if (!hit) return false
    }
    if (f.role !== 'all' && rowRole(r) !== f.role) return false
    if (f.club === 'yes' && r.clubStatus !== 'confirmed') return false
    if (f.club === 'pending' && r.clubStatus !== 'pending' && r.clubStatus !== 'rejected') return false
    if (f.club === 'no' && r.clubStatus !== 'none') return false
    if (f.locked === 'yes' && !r.locked) return false
    if (f.locked === 'no' && r.locked) return false
    return true
  })
}

/** Number of active (non-default) filters, for the "Filter (2)" chip. */
export function activeFilterCount(filters = {}) {
  const f = { ...EMPTY_FILTERS, ...filters }
  return ['role', 'club', 'locked'].filter((k) => f[k] !== 'all').length
}

// ------------------------------------------------------------------ CSV (Swiss Excel)

const ROLE_TEXT = { admin: 'Admin', turnierleiter: 'Turnierleiter', mitglied: 'Mitglied' }
export const CSV_HEADER = ['Name', 'E-Mail', 'Rolle', 'Klubmitglied', 'Gesperrt', 'Runden']

/** One CSV cell: quotes when needed, doubles quotes, defuses spreadsheet formulas (=, +, -, @). */
export function csvCell(value) {
  let s = value == null ? '' : String(value)
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s
  return /[;"\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s
}

/**
 * CSV text for the given rows: UTF-8 BOM (Excel recognises umlauts), `;` separators (Swiss/German
 * Excel), CRLF line ends. "Runden" is only known for members in the club ranking, otherwise empty.
 */
export function membersToCsv(rows) {
  const lines = [CSV_HEADER, ...rows.map((r) => [
    r.name,
    r.email || '',
    ROLE_TEXT[rowRole(r)],
    { confirmed: 'ja', pending: 'unbestätigt', rejected: 'abgelehnt', none: 'nein' }[r.clubStatus] || 'nein',
    r.locked ? 'ja' : 'nein',
    r.rounds == null ? '' : r.rounds,
  ])]
  return '\ufeff' + lines.map((l) => l.map(csvCell).join(';')).join('\r\n') + '\r\n'
}

export function csvFileName(date = new Date()) {
  const p = (n) => String(n).padStart(2, '0')
  return `mitglieder-${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}.csv`
}

// ------------------------------------------------------------------ small formatters

export function formatDate(ms) {
  if (!ms) return '–'
  return new Date(ms).toLocaleDateString('de-CH', { day: '2-digit', month: '2-digit', year: 'numeric' })
}

/** Validates the editable profile fields; returns an error text or ''. */
export function validateProfile({ firstname, lastname }) {
  const f = String(firstname ?? '').trim()
  const l = String(lastname ?? '').trim()
  if (!f && !l) return 'Bitte Vor- oder Nachname angeben.'
  if (f.length > 60 || l.length > 60) return 'Name: höchstens 60 Zeichen.'
  return ''
}

// ------------------------------------------------------------------ Cloud Functions errors

/**
 * Turns an error from a callable (firebase/functions) into a German message and a kind:
 *   'unavailable'  the function is not deployed yet / not reachable (404, network, CORS) -> show a hint
 *   'denied' | 'auth' | 'rejected' | 'timeout' | 'other'
 * The SDK reports an unreachable endpoint as code 'functions/internal' with a bare message
 * ("internal" / "internal [0]"); errors thrown by our own functions carry a German message instead.
 */
export function functionsErrorInfo(err) {
  const code = String(err?.code || '').replace(/^functions\//, '')
  const message = String(err?.message || '')
  if (code === 'not-found' || code === 'unavailable' || (code === 'internal' && /^(internal(\s*\[\d*\])?)?$/i.test(message.trim()))) {
    return {
      kind: 'unavailable',
      message: 'Diese Funktion ist noch nicht aktiv (die Cloud Functions sind noch nicht veröffentlicht) oder gerade nicht erreichbar.',
    }
  }
  if (code === 'permission-denied') return { kind: 'denied', message: 'Keine Berechtigung. Nur Admins dürfen das.' }
  if (code === 'unauthenticated') return { kind: 'auth', message: 'Bitte melde dich erneut an.' }
  if (code === 'deadline-exceeded') {
    return { kind: 'timeout', message: 'Zeitüberschreitung. Bitte erneut versuchen, das ist gefahrlos möglich.' }
  }
  if (code === 'failed-precondition' || code === 'invalid-argument') {
    return { kind: 'rejected', message: message || 'Anfrage abgelehnt.' }
  }
  return { kind: 'other', message: message || 'Unbekannter Fehler.' }
}

/** What a member must type before the account is deleted: the full name, or LÖSCHEN without a name. */
export function deletePhrase(row) {
  return row?.hasProfile && row.name && row.name !== 'Ohne Namen' ? row.name : 'LÖSCHEN'
}

/** Typed phrase matches (case-insensitive, whitespace collapsed). */
export function phraseMatches(input, phrase) {
  const norm = (v) => String(v ?? '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('de-CH')
  return norm(phrase) !== '' && norm(input) === norm(phrase)
}
