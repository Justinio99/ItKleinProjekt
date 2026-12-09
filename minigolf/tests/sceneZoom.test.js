import { describe, expect, it } from 'vitest'
import { MAX_ZOOM, constrain, fitView, panBy, viewBoxOf, zoomAt, zoomFactor } from '../src/lib/sceneZoom'

const bounds = { minX: -100, minY: -50, maxX: 900, maxY: 250, width: 1000, height: 300 }

describe('sceneZoom', () => {
  it('fits the whole bounds into containers of any aspect', () => {
    const land = fitView(bounds, 16 / 9)
    expect(land.w / land.h).toBeCloseTo(16 / 9)
    expect(land.w).toBeGreaterThanOrEqual(1000)
    const port = fitView(bounds, 0.46)
    expect(port.w / port.h).toBeCloseTo(0.46)
    expect(port.h).toBeGreaterThanOrEqual(300)
    expect(port.cx).toBe(400)
  })
  it('zooms around the anchor point and clamps to 1x .. MAX_ZOOM', () => {
    const fit = fitView(bounds, 2)
    const anchor = [700, 100]
    const z = zoomAt(fit, fit, 2, anchor)
    expect(zoomFactor(z, fit)).toBeCloseTo(2)
    // anchor keeps its relative position in the view
    const rel = (v) => [(anchor[0] - (v.cx - v.w / 2)) / v.w, (anchor[1] - (v.cy - v.h / 2)) / v.h]
    expect(rel(z)[0]).toBeCloseTo(rel(fit)[0])
    expect(rel(z)[1]).toBeCloseTo(rel(fit)[1])
    expect(zoomFactor(zoomAt(fit, fit, 100, anchor), fit)).toBe(MAX_ZOOM)
    expect(zoomFactor(zoomAt(fit, fit, 0.01, anchor), fit)).toBe(1)
  })
  it('pan is limited to the bounds and centred when the view is larger', () => {
    const fit = fitView(bounds, 2)
    const z = zoomAt(fit, fit, 3, null)
    const far = panBy(z, fit, 1e5, -1e5, bounds)
    expect(far.cx + far.w / 2).toBeLessThanOrEqual(bounds.maxX + bounds.width * 0.08 + 1e-6)
    expect(far.cy - far.h / 2).toBeGreaterThanOrEqual(bounds.minY - Math.max(bounds.width, bounds.height) * 0.08 - 1e-6)
    const c = constrain({ ...fit, cx: 5000, cy: 5000 }, fit, bounds)
    expect(c.cx).toBe(480) // shifted by the 8 % margin
    expect(c.cy).toBe(100)
  })
  it('formats a viewBox', () => {
    expect(viewBoxOf({ cx: 0, cy: 0, w: 100, h: 50 })).toBe('-50.00 -25.00 100.00 50.00')
  })
})
