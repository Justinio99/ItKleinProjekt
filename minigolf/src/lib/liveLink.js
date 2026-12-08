// Links to the live leaderboard of a tournament (/turniere/:id/live).
// The view needs a login (Mitglied or higher), so a link/QR code alone never exposes data.

export function liveBoardPath(id, { tv = false } = {}) {
  return `/turniere/${encodeURIComponent(id)}/live${tv ? '?tv=1' : ''}`
}

export function liveBoardUrl(id, opts = {}) {
  const origin = typeof location !== 'undefined' ? location.origin : ''
  return origin + liveBoardPath(id, opts)
}

/** QR code as data URL (the qrcode library is loaded lazily). */
export async function qrDataUrl(text, width = 440) {
  const QRCode = (await import('qrcode')).default
  return QRCode.toDataURL(text, {
    errorCorrectionLevel: 'M',
    margin: 1,
    width,
    color: { dark: '#050b07', light: '#ffffff' },
  })
}
