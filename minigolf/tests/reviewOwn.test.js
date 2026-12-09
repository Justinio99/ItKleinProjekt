import { describe, it, expect } from 'vitest'
import { canResolveReview, resolveReview, ENTRY } from '../src/lib/tournaments'

describe('Prüfung: eigene Runde', () => {
  const own = { id: 'a_t_1', uid: 'adm', status: ENTRY.review }
  const other = { id: 'b_t_1', uid: 'bob', status: ENTRY.review }

  it('a manager cannot resolve their own round, but another player\'s', () => {
    expect(canResolveReview(own, 'adm')).toBe(false)
    expect(canResolveReview(other, 'adm')).toBe(true)
  })

  it('only entries in review can be resolved, and a user id is required', () => {
    expect(canResolveReview({ ...other, status: ENTRY.confirmed }, 'adm')).toBe(false)
    expect(canResolveReview(other, '')).toBe(false)
    expect(canResolveReview(null, 'adm')).toBe(false)
  })

  it('resolveReview refuses an own round with a clear message before touching Firestore', async () => {
    await expect(resolveReview('t1', own.id, true, 'adm', '', own)).rejects.toThrow(/eigene Runde/)
  })
})
