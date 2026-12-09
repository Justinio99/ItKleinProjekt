// Zoom + pan of the hole diagram: a view-space rectangle (cx, cy, w, h) shown in the SVG, independent of
// the container's aspect ratio ("meet": the whole view is always visible). Pure helpers, no DOM.

export const MAX_ZOOM = 6

const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi)

/** The whole bounds fitted into a container of aspect `aspect` (w / h): the "100 %" view. */
export function fitView(bounds, aspect) {
  const a = aspect > 0 ? aspect : bounds.width / bounds.height
  let w = bounds.width
  let h = bounds.height
  if (w / h > a) h = w / a
  else w = h * a
  return { cx: (bounds.minX + bounds.maxX) / 2, cy: (bounds.minY + bounds.maxY) / 2, w, h }
}

/** Zoom factor relative to the fitted view (>= 1). */
export const zoomFactor = (view, fit) => (view && fit ? fit.w / view.w : 1)

/**
 * Zooms `view` by `factor` (> 1 = in) keeping the scene point `anchor` [x, y] under the same screen
 * position. Clamped to 1x .. MAX_ZOOM of `fit` and kept over the bounds.
 */
export function zoomAt(view, fit, factor, anchor, bounds = null) {
  const z = clamp(zoomFactor(view, fit) * factor, 1, MAX_ZOOM)
  const k = (fit.w / z) / view.w
  const ax = anchor ? anchor[0] : view.cx
  const ay = anchor ? anchor[1] : view.cy
  const next = { cx: ax + (view.cx - ax) * k, cy: ay + (view.cy - ay) * k, w: fit.w / z, h: fit.h / z }
  return constrain(next, fit, bounds)
}

/** Moves the view by (dx, dy) scene units. */
export function panBy(view, fit, dx, dy, bounds = null) {
  return constrain({ ...view, cx: view.cx + dx, cy: view.cy + dy }, fit, bounds)
}

/** Keeps the view within the bounds (plus a small margin); centres it on an axis where it is larger than the bounds. */
export function constrain(view, fit, bounds) {
  if (!bounds) return view
  const m = Math.max(bounds.width, bounds.height) * 0.08
  const axis = (c, size, lo, hi) => {
    if (size >= hi - lo + 2 * m) return (lo + hi) / 2
    return clamp(c, lo - m + size / 2, hi + m - size / 2)
  }
  return { ...view, cx: axis(view.cx, view.w, bounds.minX, bounds.maxX), cy: axis(view.cy, view.h, bounds.minY, bounds.maxY) }
}

export const viewBoxOf = (v) => `${(v.cx - v.w / 2).toFixed(2)} ${(v.cy - v.h / 2).toFixed(2)} ${v.w.toFixed(2)} ${v.h.toFixed(2)}`
