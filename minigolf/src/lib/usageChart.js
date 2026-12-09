// Small helpers for the SVG charts of the usage statistics page (pure).

/** Rounds a chart maximum up to a "nice" number (1, 2, 5, 10, 20, 50, …); min 4. */
export function niceMax(v) {
  const n = Math.max(4, Math.ceil(v))
  const pow = 10 ** Math.floor(Math.log10(n))
  for (const m of [1, 2, 5, 10]) if (n <= m * pow) return m * pow
  return 10 * pow
}

const MONTHS = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez']

/** '2026-12-09' -> '9.12.' ; '2026-12' -> 'Dez' */
export function shortLabel(key) {
  if (key.length === 7) return MONTHS[Number(key.slice(5, 7)) - 1] || key
  return `${Number(key.slice(8, 10))}.${Number(key.slice(5, 7))}.`
}
