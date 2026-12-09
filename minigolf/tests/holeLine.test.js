import { describe, expect, it } from 'vitest'
import { ballAt, banksHit, cameraAt, holeAnimation, isValidLine, project, toPath, travelled } from '../src/lib/holeLine'
import bahn1 from '../public/hole-videos/bahn1-line.json'

const pts = [[0, 0, 0], [0.5, 0.5, 1000], [1, 1, 3000]]

describe('holeLine', () => {
  it('interpolates the ball along the timed points', () => {
    expect(ballAt(pts, -5)).toEqual([0, 0])
    expect(ballAt(pts, 500)).toEqual([0.25, 0.25])
    expect(ballAt(pts, 2000)).toEqual([0.75, 0.75])
    expect(ballAt(pts, 9999)).toEqual([1, 1])
  })
  it('draws only the part the ball has travelled', () => {
    expect(travelled(pts, -1)).toEqual([])
    expect(travelled(pts, 500)).toEqual([[0, 0], [0.25, 0.25]])
    expect(travelled(pts, 3000)).toEqual([[0, 0], [0.5, 0.5], [1, 1], [1, 1]])
  })
  it('projects through identity and a pure shift', () => {
    expect(project([1, 0, 0, 0, 1, 0, 0, 0], 0.3, 0.7)).toEqual([0.3, 0.7])
    const [x, y] = project([1, 0, 0.1, 0, 1, -0.2, 0, 0], 0.3, 0.7)
    expect(x).toBeCloseTo(0.4)
    expect(y).toBeCloseTo(0.5)
  })
  it('interpolates the camera between frames and clamps at the ends', () => {
    const cam = { fps: 10, homographies: [[1, 0, 0, 0, 1, 0, 0, 0], [1, 0, 1, 0, 1, 0, 0, 0]] }
    expect(cameraAt(cam, 0.05)[2]).toBeCloseTo(0.5)
    expect(cameraAt(cam, 5)[2]).toBe(1)
    expect(cameraAt(null, 1)).toEqual([1, 0, 0, 0, 1, 0, 0, 0])
  })
  it('shows banks once hit', () => {
    expect(banksHit([[0, 0, 100], [1, 1, 900], [0.5, 0.5]], 500)).toEqual([[0, 0, 100], [0.5, 0.5]])
  })
  it('builds an SVG path', () => {
    expect(toPath([[0, 0], [0.5, 1]], 100, 50)).toBe('M0.0 0.0 L50.0 50.0')
  })
  it('validates documents', () => {
    expect(isValidLine({ line: { points: pts } })).toBe(true)
    expect(isValidLine({ line: { points: [[0, 0, 0]] } })).toBe(false)
    expect(isValidLine({ line: { points: [[0, 0, 5], [1, 1, 1]] } })).toBe(false)
    expect(isValidLine({ line: { points: pts }, camera: { homographies: [[1, 2]] } })).toBe(false)
    expect(isValidLine(null)).toBe(false)
  })
  it('hole 1 prototype data is valid and covers the whole clip', () => {
    expect(isValidLine(bahn1)).toBe(true)
    expect(bahn1.camera.homographies.length).toBeGreaterThanOrEqual(Math.floor((bahn1.video.durationMs / 1000) * bahn1.video.fps))
    expect(holeAnimation(1).video).toMatch(/bahn1\.mp4$/)
    expect(holeAnimation(2)).toBeNull()
  })
})
