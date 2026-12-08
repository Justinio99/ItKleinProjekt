import { describe, expect, it } from 'vitest'
import {
  CSV_HEADER,
  EMPTY_FILTERS,
  activeFilterCount,
  buildMemberRows,
  csvCell,
  csvFileName,
  ADMIN_CHECK_FAILED_MESSAGE,
  LAST_ADMIN_MESSAGE,
  deletePhrase,
  functionsErrorInfo,
  isLastAdmin,
  phraseMatches,
  filterMembers,
  formatDate,
  memberName,
  membersToCsv,
  rowRole,
  sortMembers,
  validateProfile,
} from '../src/lib/members'
import { sanitizePath } from '../src/lib/analytics'
import { ADMIN_CHECK_FAILED_MESSAGE, LAST_ADMIN_MESSAGE, isLastAdmin } from '../src/lib/lastAdmin'
import { ROLE, roleAllows } from '../src/lib/roles'

const users = [
  { id: 'u1', data: { firstname: 'Anna', lastname: 'Muster', isClubMember: true, clubOptIn: true, email: 'anna@example.com' } },
  { id: 'u2', data: { firstname: 'Beat', lastname: 'Käser', isClubMember: false } },
  { id: 'u3', data: { firstname: 'Çiğdem', lastname: 'Öztürk', isClubMember: true, email: 'c.oeztuerk@example.com' } },
  { id: 'u4', data: { firstname: '', lastname: '' } },
  { id: 'adm', data: { firstname: 'Ada', lastname: 'Admin', isClubMember: true, email: 'ada@example.com' } },
]
const roles = [
  { id: 'adm', data: { role: 'admin' } },
  { id: 'u3', data: { role: 'turnierleiter' } },
  { id: 'ghost', data: { role: 'admin' } }, // role without profile
  { id: 'u2', data: { role: 'superuser' } }, // unknown value is ignored
]
const locks = [{ id: 'u2', data: { reason: 'Regelverstoss', lockedAt: 1700000000000, lockedBy: 'adm' } }]
const stats = [{ id: 'u1', data: { rounds: 12, avg: 41.25, best: 33, aces: 3, updatedAt: 1730000000000 } }]
const rows = buildMemberRows({ users, roles, locks, stats })
const by = (uid) => rows.find((r) => r.uid === uid)

describe('buildMemberRows', () => {
  it('joins users, roles, locks and stats', () => {
    expect(rows).toHaveLength(6)
    expect(by('u1')).toMatchObject({ name: 'Anna Muster', email: 'anna@example.com', rounds: 12, avg: 41.25, lastGameAt: 1730000000000, locked: false })
    expect(by('u2')).toMatchObject({ locked: true, lockReason: 'Regelverstoss', lockedBy: 'adm', role: null, rounds: null })
    expect(by('adm').role).toBe('admin')
    expect(by('u3').role).toBe('turnierleiter')
  })
  it('keeps role-only accounts and names unnamed profiles', () => {
    expect(by('ghost')).toMatchObject({ hasProfile: false, name: 'Unbekannt (kein Profil)', role: 'admin' })
    expect(by('u4').name).toBe('Ohne Namen')
    expect(memberName({ firstname: 'A' })).toBe('A')
  })
  it('rowRole falls back to mitglied', () => {
    expect(rowRole(by('u1'))).toBe('mitglied')
    expect(rowRole(by('u2'))).toBe('mitglied')
    expect(rowRole(by('adm'))).toBe('admin')
  })
})

describe('filterMembers', () => {
  const names = (f) => filterMembers(rows, f).map((r) => r.uid).sort()
  it('returns everything without filters', () => {
    expect(names({})).toHaveLength(6)
    expect(names(EMPTY_FILTERS)).toHaveLength(6)
  })
  it('searches name and e-mail case-insensitively', () => {
    expect(names({ q: 'ANNA' })).toEqual(['u1'])
    expect(names({ q: 'example.com' })).toEqual(['adm', 'u1', 'u3'])
    expect(names({ q: '  muster ' })).toEqual(['u1'])
    expect(names({ q: 'nope' })).toEqual([])
  })
  it('searches the start of the uid but not the middle', () => {
    expect(names({ q: 'gho' })).toEqual(['ghost'])
    expect(names({ q: 'host' })).toEqual([])
  })
  it('filters by role', () => {
    expect(names({ role: 'admin' })).toEqual(['adm', 'ghost'])
    expect(names({ role: 'turnierleiter' })).toEqual(['u3'])
    expect(names({ role: 'mitglied' })).toEqual(['u1', 'u2', 'u4'])
  })
  it('filters by club member and locked', () => {
    expect(names({ club: 'yes' })).toEqual(['adm', 'u1', 'u3'])
    expect(names({ club: 'no' })).toEqual(['ghost', 'u2', 'u4'])
    expect(names({ locked: 'yes' })).toEqual(['u2'])
    expect(names({ locked: 'no' })).toHaveLength(5)
  })
  it('combines search and filters', () => {
    expect(names({ q: 'example', role: 'mitglied', club: 'yes' })).toEqual(['u1'])
    expect(names({ role: 'admin', locked: 'yes' })).toEqual([])
  })
  it('counts active filters (search not included)', () => {
    expect(activeFilterCount({})).toBe(0)
    expect(activeFilterCount({ q: 'x', role: 'admin', locked: 'yes' })).toBe(2)
  })
})

describe('sortMembers', () => {
  it('puts admins first, then Turnierleiter, then members by name (umlauts sort naturally)', () => {
    expect(sortMembers(rows).map((r) => r.uid)).toEqual(['adm', 'ghost', 'u3', 'u1', 'u2', 'u4'])
  })
  it('does not mutate the input', () => {
    const copy = [...rows]
    sortMembers(rows)
    expect(rows).toEqual(copy)
  })
})

describe('CSV export', () => {
  const csv = membersToCsv(sortMembers(rows))
  const lines = csv.split('\r\n')
  it('starts with a UTF-8 BOM and uses semicolons + CRLF', () => {
    expect(csv.charCodeAt(0)).toBe(0xfeff)
    expect(lines[0]).toBe('\ufeff' + CSV_HEADER.join(';'))
    expect(csv.endsWith('\r\n')).toBe(true)
    expect(lines[0].split(';')).toHaveLength(6)
  })
  it('writes one line per member with role, flags and rounds', () => {
    expect(lines).toHaveLength(1 + rows.length + 1) // header + rows + trailing empty
    expect(lines).toContain('Anna Muster;anna@example.com;Mitglied;ja;nein;12')
    expect(lines).toContain('Beat Käser;;Mitglied;nein;ja;')
    expect(lines).toContain('Çiğdem Öztürk;c.oeztuerk@example.com;Turnierleiter;ja;nein;')
  })
  it('quotes cells with separators, quotes and newlines', () => {
    expect(csvCell('a;b')).toBe('"a;b"')
    expect(csvCell('say "hi"')).toBe('"say ""hi"""')
    expect(csvCell('x\ny')).toBe('"x\ny"')
    expect(csvCell('plain')).toBe('plain')
    expect(csvCell(null)).toBe('')
    expect(csvCell(0)).toBe('0')
  })
  it('defuses spreadsheet formulas', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`)
    expect(csvCell('+41 79')).toBe("'+41 79")
    expect(csvCell('@x')).toBe("'@x")
    expect(csvCell('-1')).toBe("'-1")
  })
  it('exports an empty list as header only', () => {
    expect(membersToCsv([])).toBe('\ufeff' + CSV_HEADER.join(';') + '\r\n')
  })
  it('builds a dated file name', () => {
    expect(csvFileName(new Date(2026, 11, 8))).toBe('mitglieder-2026-12-08.csv')
  })
})

describe('helpers', () => {
  it('validateProfile', () => {
    expect(validateProfile({ firstname: 'A', lastname: '' })).toBe('')
    expect(validateProfile({ firstname: ' ', lastname: ' ' })).not.toBe('')
    expect(validateProfile({ firstname: 'x'.repeat(61), lastname: 'B' })).not.toBe('')
  })
  it('formatDate', () => {
    expect(formatDate(null)).toBe('–')
    expect(formatDate(new Date(2026, 0, 5, 12).getTime())).toMatch(/05\.01\.2026/)
  })
  it('members.manage is admin only', () => {
    expect(roleAllows(ROLE.admin, 'members.manage')).toBe(true)
    expect(roleAllows(ROLE.leader, 'members.manage')).toBe(false)
    expect(roleAllows(ROLE.member, 'members.manage')).toBe(false)
    expect(roleAllows(ROLE.guest, 'members.manage')).toBe(false)
  })
  it('never sends member ids to analytics', () => {
    expect(sanitizePath('/admin/mitglieder/AbC123uid')).toBe('/admin/mitglieder/_')
    expect(sanitizePath('/admin/mitglieder')).toBe('/admin/mitglieder')
    expect(sanitizePath('/join/ABCD2345')).toBe('/join/_')
  })
})

describe('Cloud Functions client helpers', () => {
  const e = (code, message) => ({ code, message })
  it('classifies an undeployed / unreachable function as "unavailable"', () => {
    for (const err of [e('functions/not-found', 'NOT_FOUND'), e('functions/unavailable', 'x'), e('functions/internal', 'internal'), e('functions/internal', 'internal [0]'), e('functions/internal', '')]) {
      expect(functionsErrorInfo(err).kind).toBe('unavailable')
    }
    expect(functionsErrorInfo(e('functions/not-found', 'x')).message).toMatch(/noch nicht aktiv/)
  })
  it('passes on German messages from the function', () => {
    expect(functionsErrorInfo(e('functions/failed-precondition', 'Du kannst dich nicht selbst löschen.'))).toEqual({
      kind: 'rejected',
      message: 'Du kannst dich nicht selbst löschen.',
    })
    expect(functionsErrorInfo(e('functions/internal', 'Löschen unvollständig. Bitte erneut versuchen.')).kind).toBe('other')
  })
  it('maps permission, auth and timeouts', () => {
    expect(functionsErrorInfo(e('functions/permission-denied', 'x')).kind).toBe('denied')
    expect(functionsErrorInfo(e('functions/unauthenticated', 'x')).kind).toBe('auth')
    expect(functionsErrorInfo(e('functions/deadline-exceeded', 'x')).kind).toBe('timeout')
    expect(functionsErrorInfo(undefined).kind).toBe('other')
  })
  it('deletePhrase / phraseMatches require the member name', () => {
    expect(deletePhrase(by('u1'))).toBe('Anna Muster')
    expect(deletePhrase(by('u4'))).toBe('LÖSCHEN')
    expect(deletePhrase(by('ghost'))).toBe('LÖSCHEN')
    expect(phraseMatches(' anna   MUSTER ', 'Anna Muster')).toBe(true)
    expect(phraseMatches('Anna', 'Anna Muster')).toBe(false)
    expect(phraseMatches('', '')).toBe(false)
    expect(phraseMatches('löschen', 'LÖSCHEN')).toBe(true)
  })
  it('reads authDisabled from the lock doc', () => {
    const r = buildMemberRows({ users: [{ id: 'a', data: { firstname: 'A' } }], locks: [{ id: 'a', data: { reason: 'x', authDisabled: true } }] })[0]
    expect(r.authDisabled).toBe(true)
    expect(by('u2').authDisabled).toBe(false)
  })
})

describe('last-admin protection (self-deletion)', () => {
  const r = (id, role) => ({ id, data: { role } })
  it('is true only for the single remaining admin', () => {
    expect(isLastAdmin('a', [r('a', 'admin')])).toBe(true)
    expect(isLastAdmin('a', [r('a', 'admin'), r('b', 'admin')])).toBe(false)
    expect(isLastAdmin('a', [r('a', 'admin'), r('t', 'turnierleiter')])).toBe(true)
  })
  it('is false for non-admins and unknown users', () => {
    expect(isLastAdmin('m', [r('a', 'admin'), r('m', 'turnierleiter')])).toBe(false)
    expect(isLastAdmin('x', [])).toBe(false)
    expect(isLastAdmin('x', [r('x', 'superuser')])).toBe(false)
  })
  it('has a clear German message', () => {
    expect(LAST_ADMIN_MESSAGE).toMatch(/letzte Admin/)
    expect(ADMIN_CHECK_FAILED_MESSAGE.length).toBeGreaterThan(10)
  })
})
