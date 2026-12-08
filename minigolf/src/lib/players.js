// Automatic player colours (by player id) and initials for the avatar chips.
export const PLAYER_COLORS = [
  '#ff5a4f',
  '#ffd23f',
  '#3ddc97',
  '#4dabff',
  '#c77dff',
  '#ff9f43',
  '#2ee6d6',
  '#ff6fb1',
]

export function colorFor(id) {
  const n = Number(id) || 1
  return PLAYER_COLORS[(n - 1) % PLAYER_COLORS.length]
}

export function initials(name) {
  const parts = (name || '?').trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return '?'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[1][0]).toUpperCase()
}

const RECENT_KEY = 'mcbern.minigolf.recentNames'

export function loadRecentNames() {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]')
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(0, 8) : []
  } catch {
    return []
  }
}

export function rememberNames(names) {
  try {
    const clean = names.map((n) => n.trim()).filter(Boolean)
    const merged = [...clean, ...loadRecentNames()].filter((n, i, a) => a.indexOf(n) === i)
    localStorage.setItem(RECENT_KEY, JSON.stringify(merged.slice(0, 8)))
  } catch {
    /* ignore */
  }
}
