// Client-side share image for a finished (or running) game: podium top 3, full ranking,
// date, course branding and an optional ace highlight. Drawn directly with Canvas 2D so the
// output has an exact pixel size and needs no extra dependency.
// Loaded lazily (dynamic import) from the ranking view.

import logoUrl from '../assets/logo-mcbern.png'
import { colorFor, initials } from './players'
import { HOLE_COUNT } from './constants'

export const SHARE_FORMATS = {
  portrait: { key: 'portrait', label: 'Hochformat', width: 1080, height: 1350 },
  square: { key: 'square', label: 'Quadrat', width: 1080, height: 1080 },
}

const DISPLAY = '"Space Grotesk Variable", "Inter Variable", system-ui, sans-serif'
const SANS = '"Inter Variable", system-ui, sans-serif'

const C = {
  ink: '#050b07',
  white: '#f2f7f3',
  sun: '#ffd23f',
  mint: '#3ddc97',
  brand: '#e5322b',
}

const MEDALS = {
  1: { top: '#ffe066', bottom: '#e6a800' },
  2: { top: '#e9edf2', bottom: '#9ea8b5' },
  3: { top: '#f0b27a', bottom: '#b46a2c' },
}

let assetsPromise = null
function loadAssets() {
  if (!assetsPromise) {
    assetsPromise = (async () => {
      const logo = new Image()
      logo.src = logoUrl
      const logoReady = logo.decode ? logo.decode().then(() => logo, () => null) : Promise.resolve(logo)
      const fonts = document.fonts
        ? Promise.all([
            document.fonts.load('700 64px "Space Grotesk Variable"'),
            document.fonts.load('500 32px "Space Grotesk Variable"'),
            document.fonts.load('600 32px "Inter Variable"'),
            document.fonts.load('400 32px "Inter Variable"'),
          ]).then(() => document.fonts.ready)
        : Promise.resolve()
      const [l] = await Promise.all([logoReady, fonts.catch(() => {})])
      return { logo: l }
    })()
  }
  return assetsPromise
}

export function formatShareDate(date = new Date()) {
  return new Intl.DateTimeFormat('de-CH', { day: 'numeric', month: 'long', year: 'numeric' }).format(date)
}

/** Players with at least one hole-in-one (ace), with the hole numbers. */
export function collectAces(ranking) {
  const out = []
  for (const r of ranking) {
    const holes = []
    for (let h = 0; h < HOLE_COUNT; h++) {
      if (r.player?.played?.[h] && r.player.hits[h] === 1) holes.push(h + 1)
    }
    if (holes.length) out.push({ id: r.id, name: r.name, holes })
  }
  return out
}

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + rr, y)
  ctx.arcTo(x + w, y, x + w, y + h, rr)
  ctx.arcTo(x + w, y + h, x, y + h, rr)
  ctx.arcTo(x, y + h, x, y, rr)
  ctx.arcTo(x, y, x + w, y, rr)
  ctx.closePath()
}

function ellipsize(ctx, text, maxWidth) {
  if (ctx.measureText(text).width <= maxWidth) return text
  let t = text
  while (t.length > 1 && ctx.measureText(t + '…').width > maxWidth) t = t.slice(0, -1)
  return t.trimEnd() + '…'
}

function shade(hex, amount) {
  // amount < 0 darkens, > 0 lightens
  const n = parseInt(hex.slice(1), 16)
  const f = (c) => Math.round(amount < 0 ? c * (1 + amount) : c + (255 - c) * amount)
  const r = f((n >> 16) & 255)
  const g = f((n >> 8) & 255)
  const b = f(n & 255)
  return `rgb(${r}, ${g}, ${b})`
}

function formatScore(v) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return '–'
  return Number.isInteger(v) ? String(v) : v.toFixed(1)
}

function scoreUnit(v, net) {
  if (net) return 'Netto'
  return v === 1 ? 'Schlag' : 'Schläge'
}

function drawBackground(ctx, W, H) {
  ctx.fillStyle = C.ink
  ctx.fillRect(0, 0, W, H)

  let g = ctx.createRadialGradient(W / 2, -H * 0.08, 0, W / 2, -H * 0.08, H * 0.75)
  g.addColorStop(0, 'rgba(31, 122, 68, 0.75)')
  g.addColorStop(1, 'rgba(31, 122, 68, 0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, W, H)

  g = ctx.createRadialGradient(W * 1.02, H * 1.02, 0, W * 1.02, H * 1.02, W * 0.8)
  g.addColorStop(0, 'rgba(229, 50, 43, 0.28)')
  g.addColorStop(1, 'rgba(229, 50, 43, 0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, W, H)

  g = ctx.createRadialGradient(0, H * 0.7, 0, 0, H * 0.7, W * 0.6)
  g.addColorStop(0, 'rgba(255, 210, 63, 0.09)')
  g.addColorStop(1, 'rgba(255, 210, 63, 0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, W, H)

  // outer frame
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.10)'
  ctx.lineWidth = 3
  roundRect(ctx, 26, 26, W - 52, H - 52, 48)
  ctx.stroke()
}

/** Compact horizontal header: logo left, kicker + wordmark + date right. Returns bottom y. */
function drawHeader(ctx, W, top, logo, dateText, kicker, s) {
  const logoSize = 168 * s
  const gap = 36 * s
  const kickerSize = 25 * s
  const titleSize = 70 * s
  const dateSize = 32 * s

  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.font = `700 ${titleSize}px ${DISPLAY}`
  const a = 'Minigolf '
  const b = 'Bern-Waldau'
  const wa = ctx.measureText(a).width
  const wb = ctx.measureText(b).width
  const textW = wa + wb
  const groupW = logoSize + gap + textW
  const x0 = (W - groupW) / 2

  const cy = top + logoSize / 2
  const cx = x0 + logoSize / 2
  const glow = ctx.createRadialGradient(cx, cy, logoSize * 0.3, cx, cy, logoSize * 1.05)
  glow.addColorStop(0, 'rgba(229, 50, 43, 0.45)')
  glow.addColorStop(1, 'rgba(229, 50, 43, 0)')
  ctx.fillStyle = glow
  ctx.beginPath()
  ctx.arc(cx, cy, logoSize * 1.05, 0, Math.PI * 2)
  ctx.fill()

  if (logo) {
    ctx.save()
    ctx.beginPath()
    ctx.arc(cx, cy, logoSize / 2, 0, Math.PI * 2)
    ctx.clip()
    ctx.drawImage(logo, cx - logoSize / 2, cy - logoSize / 2, logoSize, logoSize)
    ctx.restore()
  }
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)'
  ctx.lineWidth = 5
  ctx.beginPath()
  ctx.arc(cx, cy, logoSize / 2 + 2, 0, Math.PI * 2)
  ctx.stroke()

  // text block, vertically centred against the logo
  const tx = x0 + logoSize + gap
  const lineGap1 = 16 * s
  const lineGap2 = 18 * s
  const blockH = kickerSize + lineGap1 + titleSize * 0.74 + lineGap2 + dateSize
  let y = cy - blockH / 2 + kickerSize * 0.8

  ctx.font = `700 ${kickerSize}px ${SANS}`
  ctx.fillStyle = 'rgba(255, 255, 255, 0.55)'
  ctx.letterSpacing = `${6 * s}px`
  ctx.fillText(kicker.toUpperCase(), tx, y)
  ctx.letterSpacing = '0px'

  y += lineGap1 + titleSize * 0.74
  ctx.font = `700 ${titleSize}px ${DISPLAY}`
  ctx.fillStyle = C.white
  ctx.fillText(a, tx, y)
  ctx.fillStyle = C.sun
  ctx.fillText(b, tx + wa, y)

  y += lineGap2 + dateSize * 0.8
  ctx.font = `500 ${dateSize}px ${SANS}`
  ctx.fillStyle = 'rgba(255, 255, 255, 0.7)'
  ctx.fillText(dateText, tx, y)

  return top + logoSize
}

function drawCrown(ctx, cx, bottom, size) {
  // Same crown shape as the in-app podium (viewBox 0 0 64 48). `size` = height.
  const k = size / 48
  ctx.save()
  ctx.translate(cx - 32 * k, bottom - 48 * k)
  ctx.scale(k, k)
  ctx.shadowColor = 'rgba(255, 210, 63, 0.55)'
  ctx.shadowBlur = 18
  const p = new Path2D('M6 40 L2 12 L18 26 L32 4 L46 26 L62 12 L58 40 Z')
  ctx.fillStyle = '#f5c518'
  ctx.fill(p)
  ctx.shadowBlur = 0
  ctx.lineJoin = 'round'
  ctx.lineWidth = 2.5
  ctx.strokeStyle = '#b8860b'
  ctx.stroke(p)
  roundRect(ctx, 6, 38, 52, 7, 3)
  ctx.fillStyle = '#e0a800'
  ctx.fill()
  ctx.lineWidth = 2
  ctx.stroke()
  const dot = (x, y, r, col) => {
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fillStyle = col
    ctx.fill()
  }
  dot(32, 24, 3.2, '#d7261e')
  dot(16, 30, 2.6, '#2f8f4e')
  dot(48, 30, 2.6, '#2f8f4e')
  ctx.restore()
}

function drawAvatar(ctx, cx, cy, r, id, name) {
  const col = colorFor(id)
  const g = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r)
  g.addColorStop(0, col)
  g.addColorStop(1, shade(col, -0.3))
  ctx.save()
  ctx.shadowColor = 'rgba(0, 0, 0, 0.45)'
  ctx.shadowBlur = 18
  ctx.shadowOffsetY = 6
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.arc(cx, cy, r, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)'
  ctx.lineWidth = Math.max(2, r * 0.06)
  ctx.beginPath()
  ctx.arc(cx, cy, r, 0, Math.PI * 2)
  ctx.stroke()
  ctx.fillStyle = '#07110b'
  ctx.font = `700 ${r * 0.8}px ${DISPLAY}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(initials(name), cx, cy + r * 0.05)
  ctx.textBaseline = 'alphabetic'
}

function drawBlock(ctx, x, y, w, h, place, label) {
  const m = MEDALS[place] || MEDALS[3]
  const r = 26
  const blockPath = () => {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.lineTo(x + w, y + h - 6)
  ctx.arcTo(x + w, y + h, x + w - 6, y + h, 6)
  ctx.lineTo(x + 6, y + h)
  ctx.arcTo(x, y + h, x, y + h - 6, 6)
  ctx.lineTo(x, y + r)
  ctx.arcTo(x, y, x + r, y, r)
  ctx.closePath()
  }
  ctx.save()
  blockPath()
  const g = ctx.createLinearGradient(0, y, 0, y + h)
  g.addColorStop(0, m.top)
  g.addColorStop(1, m.bottom)
  if (place === 1) {
    ctx.shadowColor = 'rgba(255, 210, 63, 0.4)'
    ctx.shadowBlur = 50
  } else {
    ctx.shadowColor = 'rgba(0, 0, 0, 0.4)'
    ctx.shadowBlur = 30
    ctx.shadowOffsetY = 10
  }
  ctx.fillStyle = g
  ctx.fill()
  ctx.shadowBlur = 0
  ctx.shadowOffsetY = 0
  ctx.clip()
  // glossy diagonal
  const gloss = ctx.createLinearGradient(x, y, x + w, y + h)
  gloss.addColorStop(0, 'rgba(255, 255, 255, 0.35)')
  gloss.addColorStop(0.4, 'rgba(255, 255, 255, 0)')
  ctx.fillStyle = gloss
  ctx.fillRect(x, y, w, h)
  ctx.restore()

  ctx.fillStyle = 'rgba(7, 17, 11, 0.78)'
  ctx.save()
  blockPath()
  ctx.clip() // keep the place number inside short blocks
  ctx.font = `700 ${Math.min(96, w * 0.42, h * 0.62)}px ${DISPLAY}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'top'
  ctx.fillText(String(label), x + w / 2, y + Math.min(22, h * 0.12))
  ctx.restore()
  ctx.textBaseline = 'alphabetic'
}

/**
 * Draws the podium between y=top and y=bottom. Elements above each block are stacked upwards
 * from the block top; if the winner's crown would cross `top`, everything above the blocks is
 * scaled down uniformly so nothing overlaps the header.
 */
function drawPodium(ctx, W, top, bottom, ranking, compact = false, net = false) {
  const entries = ranking.slice(0, 3)
  const n = entries.length
  const gap = 18
  const totalW = 900
  // Two players: classic layout with the winner on the left (taller) and 2nd on the right.
  const slotW = n === 1 ? 380 : n === 2 ? 330 : (totalW - gap * 2) / 3
  const order = (n === 2 ? [1, 2] : [2, 1, 3]).filter((p) => p <= n)
  const slots = order.map((place) => ({ place, entry: entries[place - 1] }))

  const groundY = bottom
  const areaH = bottom - top

  // Base sizes (px on the 1080-wide canvas) for the stack above a block.
  const base = {
    gapBlockScore: 18,
    score: 56,
    gapScoreName: 10,
    name: 38,
    gapNameAvatar: 14,
    avFirst: 58, // radius
    avOther: 50,
    crown: 80, // height
    crownOverlap: 6,
  }

  const stackAbove = (isFirst, k) => {
    let h = base.gapBlockScore + base.score * 0.82 + base.gapScoreName + base.name + base.gapNameAvatar
    h += 2 * (isFirst ? base.avFirst : base.avOther)
    if (isFirst) h += base.crown - base.crownOverlap
    return h * k
  }

  // The blocks should read as a real podium: aim for a winner block ~0.78x as tall as it is
  // wide. If the area is too small, shrink the content above the blocks first.
  const topPad = 6
  const targetBlock = slotW * 0.78
  const winnerStack = stackAbove(true, 1)
  let k = 1
  if (areaH - topPad - winnerStack < targetBlock) {
    k = Math.max(compact ? 0.5 : 0.62, (areaH - topPad - targetBlock) / winnerStack)
  }
  const blockMax = Math.max(60, Math.min(slotW * 0.95, areaH - topPad - stackAbove(true, k)))

  const heights = { 1: blockMax, 2: blockMax * 0.72, 3: blockMax * 0.52 }

  const groupW = slotW * n + gap * (n - 1)
  let x = (W - groupW) / 2

  for (const slot of slots) {
    const h = heights[slot.place]
    const by = groundY - h
    drawBlock(ctx, x, by, slotW, h, slot.place, slot.entry.rank)

    const cx = x + slotW / 2
    const isFirst = slot.place === 1
    const avR = (isFirst ? base.avFirst : base.avOther) * k

    ctx.textBaseline = 'alphabetic'
    let cursor = by - base.gapBlockScore * k // baseline of the score line

    const unit = scoreUnit(slot.entry.result, net)
    ctx.font = `700 ${base.score * k}px ${DISPLAY}`
    const num = formatScore(slot.entry.result)
    const nw = ctx.measureText(num).width
    ctx.font = `500 ${27 * k}px ${SANS}`
    const uw = ctx.measureText(unit).width
    const sx = cx - (nw + 8 + uw) / 2
    ctx.textAlign = 'left'
    ctx.font = `700 ${base.score * k}px ${DISPLAY}`
    ctx.fillStyle = C.white
    ctx.fillText(num, sx, cursor)
    ctx.font = `500 ${27 * k}px ${SANS}`
    ctx.fillStyle = 'rgba(255, 255, 255, 0.6)'
    ctx.fillText(unit, sx + nw + 8, cursor)

    cursor -= base.score * k * 0.82 + base.gapScoreName * k + base.name * k * 0.2
    ctx.textAlign = 'center'
    ctx.font = `700 ${base.name * k}px ${DISPLAY}`
    ctx.fillStyle = C.white
    ctx.fillText(ellipsize(ctx, slot.entry.name, slotW - 16), cx, cursor)

    const nameTop = cursor - base.name * k * 0.74
    const avCy = nameTop - base.gapNameAvatar * k - avR
    drawAvatar(ctx, cx, avCy, avR, slot.entry.id, slot.entry.name)

    if (isFirst) {
      drawCrown(ctx, cx, avCy - avR + base.crownOverlap * k, base.crown * k)
    }
    x += slotW + gap
  }

  // ground line
  const gl = ctx.createLinearGradient(W / 2 - 480, 0, W / 2 + 480, 0)
  gl.addColorStop(0, 'rgba(255, 255, 255, 0)')
  gl.addColorStop(0.5, 'rgba(255, 255, 255, 0.4)')
  gl.addColorStop(1, 'rgba(255, 255, 255, 0)')
  ctx.fillStyle = gl
  roundRect(ctx, W / 2 - 480, groundY - 2, 960, 5, 3)
  ctx.fill()
}

function drawRankingList(ctx, W, top, bottom, ranking, net = false) {
  const rows = ranking.length
  const x = 70
  const w = W - 140
  const pad = 18
  const avail = bottom - top - pad * 2
  const rowGap = 10
  const rowH = Math.min(84, (avail - rowGap * (rows - 1)) / rows)
  const listH = rows * rowH + rowGap * (rows - 1)
  const cardH = listH + pad * 2
  const cardY = top + (bottom - top - cardH) / 2

  roundRect(ctx, x, cardY, w, cardH, 40)
  ctx.fillStyle = 'rgba(255, 255, 255, 0.06)'
  ctx.fill()
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.10)'
  ctx.lineWidth = 2
  ctx.stroke()

  let y = cardY + pad
  for (const r of ranking) {
    const rx = x + pad
    const rw = w - pad * 2
    roundRect(ctx, rx, y, rw, rowH, 26)
    if (r.rank === 1) {
      ctx.fillStyle = 'rgba(255, 210, 63, 0.15)'
      ctx.fill()
      ctx.strokeStyle = 'rgba(255, 210, 63, 0.4)'
      ctx.lineWidth = 2
      ctx.stroke()
    } else {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.05)'
      ctx.fill()
    }

    const cy = y + rowH / 2
    const k = Math.min(1, rowH / 76)

    // rank pill
    const pr = 28 * k
    const pcx = rx + 22 + pr
    ctx.beginPath()
    ctx.arc(pcx, cy, pr, 0, Math.PI * 2)
    ctx.fillStyle = r.rank <= 3 ? MEDALS[r.rank].top : 'rgba(255, 255, 255, 0.10)'
    ctx.fill()
    ctx.fillStyle = r.rank <= 3 ? C.ink : 'rgba(255, 255, 255, 0.8)'
    ctx.font = `700 ${30 * k}px ${DISPLAY}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(String(r.rank), pcx, cy + 1)

    // avatar
    const ar = 26 * k
    const acx = pcx + pr + 18 + ar
    ctx.textBaseline = 'alphabetic'
    drawAvatar(ctx, acx, cy, ar, r.id, r.name)

    // score on right
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'right'
    ctx.font = `500 ${24 * k}px ${SANS}`
    const unit = scoreUnit(r.result, net)
    const unitRight = rx + rw - 28
    ctx.fillStyle = 'rgba(255, 255, 255, 0.45)'
    ctx.fillText(unit, unitRight, cy + 2)
    const uw = ctx.measureText(unit).width
    ctx.font = `700 ${42 * k}px ${DISPLAY}`
    ctx.fillStyle = C.white
    ctx.fillText(formatScore(r.result), unitRight - uw - 12, cy + 1)
    const scoreW = ctx.measureText(formatScore(r.result)).width

    // name
    const nx = acx + ar + 22
    const nameMax = unitRight - uw - 12 - scoreW - 24 - nx
    ctx.textAlign = 'left'
    ctx.font = `700 ${38 * k}px ${DISPLAY}`
    ctx.fillStyle = C.white
    ctx.fillText(ellipsize(ctx, r.name, nameMax), nx, cy + 1)

    ctx.textBaseline = 'alphabetic'
    y += rowH + rowGap
  }
}

function drawAceBanner(ctx, W, top, height, aces) {
  const x = 70
  const w = W - 140
  roundRect(ctx, x, top, w, height, height / 2)
  ctx.fillStyle = 'rgba(61, 220, 151, 0.12)'
  ctx.fill()
  ctx.strokeStyle = 'rgba(61, 220, 151, 0.45)'
  ctx.lineWidth = 2
  ctx.stroke()

  const cy = top + height / 2
  const fmt = (holes) => (holes.length === 1 ? `Bahn ${holes[0]}` : `Bahnen ${holes.join(', ')}`)
  const total = aces.reduce((sum, a) => sum + a.holes.length, 0)
  const label = total === 1 ? 'Hole-in-One: ' : 'Hole-in-Ones: '

  // Candidate texts, most detailed first. Pick the first that fits; only ellipsize as a last resort.
  const candidates = [
    aces.map((a) => `${a.name} (${fmt(a.holes)})`).join('   ·   '),
    aces.map((a) => (a.holes.length > 1 ? `${a.name} (${a.holes.length}×)` : a.name)).join('   ·   '),
    aces.map((a) => a.name).join(', '),
  ]
  for (let keep = aces.length - 1; keep >= 1; keep--) {
    candidates.push(`${aces.slice(0, keep).map((a) => a.name).join(', ')} +${aces.length - keep} weitere`)
  }

  ctx.textBaseline = 'middle'
  const iconW = 46
  const maxW = w - 56 - iconW
  let fs
  let label_w = 0
  let text = candidates[0]
  outer: for (fs = 32; fs >= 22; fs -= 2) {
    ctx.font = `700 ${fs}px ${DISPLAY}`
    label_w = ctx.measureText(label).width
    ctx.font = `500 ${fs}px ${SANS}`
    for (const c of candidates) {
      if (label_w + ctx.measureText(c).width <= maxW) {
        text = c
        break outer
      }
    }
  }
  ctx.font = `500 ${fs}px ${SANS}`
  text = ellipsize(ctx, text, maxW - label_w)
  const tw = ctx.measureText(text).width
  let sx = W / 2 - (iconW + label_w + tw) / 2

  // star icon
  drawStar(ctx, sx + 17, cy, 19)
  sx += iconW
  ctx.textAlign = 'left'
  ctx.font = `700 ${fs}px ${DISPLAY}`
  ctx.fillStyle = C.mint
  ctx.fillText(label, sx, cy + 1)
  ctx.font = `500 ${fs}px ${SANS}`
  ctx.fillStyle = C.white
  ctx.fillText(text, sx + label_w, cy + 1)
  ctx.textBaseline = 'alphabetic'
}

function drawStar(ctx, cx, cy, r) {
  ctx.beginPath()
  for (let i = 0; i < 10; i++) {
    const rr = i % 2 === 0 ? r : r * 0.45
    const a = -Math.PI / 2 + (i * Math.PI) / 5
    const px = cx + Math.cos(a) * rr
    const py = cy + Math.sin(a) * rr
    if (i === 0) ctx.moveTo(px, py)
    else ctx.lineTo(px, py)
  }
  ctx.closePath()
  ctx.fillStyle = C.mint
  ctx.fill()
}

function drawFooter(ctx, W, y) {
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = `600 ${26}px ${SANS}`
  ctx.fillStyle = 'rgba(255, 255, 255, 0.45)'
  ctx.letterSpacing = '4px'
  ctx.fillText('MINIGOLF-CLUB BERN  ·  WALDAU', W / 2, y)
  ctx.letterSpacing = '0px'
  ctx.textBaseline = 'alphabetic'
}

/**
 * Renders the share image.
 * @param {object} opts
 * @param {Array} opts.ranking sorted ranking [{ id, name, result, rank, player }]
 * @param {'portrait'|'square'} opts.format
 * @param {boolean} opts.complete whether all 18 holes are scored
 * @param {boolean} opts.showAces include the ace highlight
 * @param {Date} [opts.date]
 * @returns {Promise<HTMLCanvasElement>}
 */
export async function renderShareCanvas({ ranking, format = 'portrait', complete = true, showAces = true, date, net = false }) {
  const fmt = SHARE_FORMATS[format] || SHARE_FORMATS.portrait
  const { logo } = await loadAssets()
  const W = fmt.width
  const H = fmt.height
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')

  const square = fmt.key === 'square'
  const s = square ? 0.78 : 1

  drawBackground(ctx, W, H)

  const kicker = (complete ? 'Rangliste' : 'Zwischenstand') + (net ? ' · Netto' : '')
  const headerBottom = drawHeader(ctx, W, square ? 50 : 64, logo, formatShareDate(date), kicker, s)

  const footerY = H - (square ? 58 : 70)
  const contentBottom = footerY - (square ? 30 : 40)

  const aces = showAces ? collectAces(ranking) : []
  const aceH = aces.length ? (square ? 68 : 80) : 0
  const gap = square ? 22 : 30

  const listTopLimit = contentBottom - aceH - (aceH ? gap : 0)
  const avail = listTopLimit - headerBottom - gap

  // Split the remaining space between podium and list. The list gets what its rows need
  // (capped row height), the podium gets the rest.
  const rows = ranking.length
  const rowCap = square ? 62 : 76
  const rowMin = square ? 34 : 42
  const listChrome = 36 + (rows - 1) * 10
  // Podium needs: stack above the blocks (~330) + a tall winner block (~230).
  const podiumMin = square ? 500 : 560
  const podiumMax = square ? 560 : 740
  const listH = rows * rowCap + listChrome
  let podiumH = avail - listH
  if (podiumH < podiumMin) {
    podiumH = Math.min(podiumMin, avail - (rows * rowMin + listChrome))
  }
  if (podiumH > podiumMax) podiumH = podiumMax

  const podiumTop = headerBottom + (square ? 18 : 28)
  const podiumBottom = podiumTop + podiumH
  drawPodium(ctx, W, podiumTop, podiumBottom, ranking, square, net)

  const listTop = podiumBottom + gap
  drawRankingList(ctx, W, listTop, listTopLimit, ranking, net)

  if (aceH) drawAceBanner(ctx, W, listTopLimit + gap, aceH, aces)

  drawFooter(ctx, W, footerY)
  return canvas
}

export function canvasToBlob(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Bild konnte nicht erstellt werden'))), 'image/png')
  })
}

export function shareFileName(format = 'portrait', date = new Date()) {
  const d = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
  return `minigolf-bern-waldau-${d}${format === 'square' ? '-quadrat' : ''}.png`
}

/** True if the browser can share PNG files via the Web Share API (Level 2). */
export function canShareFiles(file) {
  try {
    return Boolean(navigator.share && navigator.canShare && navigator.canShare({ files: [file] }))
  } catch {
    return false
  }
}
