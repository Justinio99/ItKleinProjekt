// «Trainingsfleiss» milestones. Practice data itself is local to the device, but the badge
// levels are remembered in the existing first-use map (users/{uid}.featureUse, guests:
// localStorage) as the hidden keys practice_1 / practice_10 / practice_50. That way the badge
// grid needs no extra context and the level survives on the account. No rules change needed:
// the owner may write any field of users/{uid}.

export const PRACTICE_MILESTONES = Object.freeze([
  { key: 'practice_1', sessions: 1 },
  { key: 'practice_10', sessions: 10 },
  { key: 'practice_50', sessions: 50 },
])

/** Feature keys to record once `count` practice sessions were done. */
export function practiceMilestoneKeys(count) {
  return PRACTICE_MILESTONES.filter((m) => count >= m.sessions).map((m) => m.key)
}

/** Sessions reached according to the recorded milestone keys (0, 1, 10 or 50). */
export function practiceSessionsFromUses(uses) {
  let n = 0
  for (const m of PRACTICE_MILESTONES) if (uses?.[m.key] != null) n = Math.max(n, m.sessions)
  return n
}
