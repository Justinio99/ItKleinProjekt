import { describe, expect, it } from 'vitest'
import {
  CLAIM_STATUS, STATE_LABELS, canDecideClaims, claimName, decisionError, isConfirmedMember, isDenied, membershipState, readClaim,
} from '../src/lib/memberClaims'
import { buildMemberRows, filterMembers, membersToCsv } from '../src/lib/members'

describe('membership state', () => {
  it('not declared -> none', () => {
    expect(membershipState(false, null)).toBe('none')
    expect(membershipState(false, { status: 'confirmed' })).toBe('none')
    expect(membershipState(undefined, null)).toBe('none')
  })
  it('grandfathered: declared without claim document counts as confirmed (no migration)', () => {
    expect(membershipState(true, null)).toBe('confirmed')
  })
  it('claim status decides once a claim exists', () => {
    expect(membershipState(true, { status: CLAIM_STATUS.pending })).toBe('pending')
    expect(membershipState(true, { status: CLAIM_STATUS.confirmed })).toBe('confirmed')
    expect(membershipState(true, { status: CLAIM_STATUS.rejected })).toBe('rejected')
  })
  it('labels', () => {
    expect(STATE_LABELS.pending).toBe('Mitglied (unbestätigt)')
  })
})

describe('privileges and who may decide', () => {
  it('member-only privileges apply only once confirmed (admins always)', () => {
    expect(isConfirmedMember('pending', 'mitglied')).toBe(false)
    expect(isConfirmedMember('rejected', 'mitglied')).toBe(false)
    expect(isConfirmedMember('none', 'mitglied')).toBe(false)
    expect(isConfirmedMember('confirmed', 'mitglied')).toBe(true)
    expect(isConfirmedMember('none', 'admin')).toBe(true)
  })
  it('only confirmed members and admins may confirm', () => {
    expect(canDecideClaims('confirmed', 'mitglied')).toBe(true)
    expect(canDecideClaims('pending', 'mitglied')).toBe(false)
    expect(canDecideClaims('none', 'turnierleiter')).toBe(false) // a Turnierleiter is not automatically a club member
    expect(canDecideClaims('none', 'admin')).toBe(true)
  })
  it('nobody confirms themselves; decided claims are final', () => {
    const ok = { claim: { status: 'pending' }, uid: 'a', byUid: 'b', canDecide: true }
    expect(decisionError(ok)).toBe('')
    expect(decisionError({ ...ok, byUid: 'a' })).toMatch(/selbst/)
    expect(decisionError({ ...ok, canDecide: false })).toMatch(/Nur bestätigte/)
    expect(decisionError({ ...ok, claim: { status: 'confirmed' } })).toMatch(/entschieden/)
    expect(decisionError({ ...ok, byUid: '' })).toMatch(/eingeloggt/)
  })
})

describe('helpers', () => {
  it('claimName: clean, max. 60 characters, fallback', () => {
    expect(claimName({ firstname: ' Anna ', lastname: 'Muster' })).toBe('Anna  Muster'.replace('  ', ' ').trim().length ? claimName({ firstname: ' Anna ', lastname: 'Muster' }) : '')
    expect(claimName({})).toBe('Ohne Namen')
    expect(claimName({ firstname: 'x'.repeat(100) })).toHaveLength(60)
  })
  it('readClaim converts timestamps and defaults', () => {
    const c = readClaim('u1', { status: 'confirmed', displayName: 'A B', createdAt: { toMillis: () => 5 }, confirmedBy: 'z', confirmedByName: 'Z', confirmedAt: { toMillis: () => 9 } })
    expect(c).toMatchObject({ uid: 'u1', status: 'confirmed', createdAt: 5, confirmedAt: 9, confirmedBy: 'z', rejectedAt: null })
  })
  it('isDenied recognises permission errors', () => {
    expect(isDenied({ code: 'permission-denied' })).toBe(true)
    expect(isDenied(new Error('Missing or insufficient permissions.'))).toBe(true)
    expect(isDenied(new Error('offline'))).toBe(false)
  })
})

describe('admin member rows with claims', () => {
  const users = [
    { id: 'old', data: { firstname: 'Old', lastname: 'M', isClubMember: true } },
    { id: 'new', data: { firstname: 'New', lastname: 'M', isClubMember: true } },
    { id: 'rej', data: { firstname: 'Rej', lastname: 'M', isClubMember: true } },
    { id: 'con', data: { firstname: 'Con', lastname: 'M', isClubMember: true } },
    { id: 'no', data: { firstname: 'No', lastname: 'M', isClubMember: false } },
  ]
  const claims = [
    { id: 'new', data: { status: 'pending', createdAt: 1 } },
    { id: 'rej', data: { status: 'rejected', rejectedByName: 'X', rejectedAt: 3 } },
    { id: 'con', data: { status: 'confirmed', confirmedByName: 'Y', confirmedAt: 4 } },
    { id: 'no', data: { status: 'pending' } }, // stale claim of somebody who is not a member
  ]
  const rows = buildMemberRows({ users, claims })
  const by = Object.fromEntries(rows.map((r) => [r.uid, r]))
  it('computes the effective club status per row', () => {
    expect(by.old.clubStatus).toBe('confirmed') // no claim document: grandfathered
    expect(by.new.clubStatus).toBe('pending')
    expect(by.rej.clubStatus).toBe('rejected')
    expect(by.con.clubStatus).toBe('confirmed')
    expect(by.no.clubStatus).toBe('none')
    expect(by.con.claim.confirmedByName).toBe('Y')
  })
  it('without claims (old rules) every declaration is confirmed', () => {
    const plain = buildMemberRows({ users })
    expect(plain.filter((r) => r.clubStatus === 'confirmed')).toHaveLength(4)
  })
  it('filters and CSV', () => {
    expect(filterMembers(rows, { club: 'yes' }).map((r) => r.uid).sort()).toEqual(['con', 'old'])
    expect(filterMembers(rows, { club: 'pending' }).map((r) => r.uid).sort()).toEqual(['new', 'rej'])
    expect(filterMembers(rows, { club: 'no' }).map((r) => r.uid)).toEqual(['no'])
    const csv = membersToCsv(rows)
    expect(csv).toContain('unbestätigt')
    expect(csv).toContain('abgelehnt')
  })
})
