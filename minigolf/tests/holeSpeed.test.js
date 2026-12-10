import { describe, expect, it } from 'vitest'
import {
  clearSpeedLocal, isSpeed, lineFromDoc, lineToDoc, loadSpeedLocal, saveSpeedLocal, sharedLineError, speedLabel, speedWord,
  suggestSpeed,
} from '../src/lib/holeScene'

function mem() {
  const m = new Map()
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }
}

describe('strength («Stärke» 1–10)', () => {
  it('accepts only integers 1..10', () => {
    for (const v of [1, 5, 10]) expect(isSpeed(v)).toBe(true)
    for (const v of [0, 11, 5.5, '5', null, NaN]) expect(isSpeed(v)).toBe(false)
  })
  it('derives the word: 1–3 sanft, 4–7 mittel, 8–10 kräftig', () => {
    expect([1, 3, 4, 7, 8, 10].map(speedWord)).toEqual(['sanft', 'sanft', 'mittel', 'mittel', 'kräftig', 'kräftig'])
    expect(speedLabel(6)).toBe('Stärke 6/10 · mittel')
    expect(speedLabel(0)).toBe('')
  })
  it('round-trips speed through the Firestore doc', () => {
    const line = { tee: [0, 0], banks: [], hole: [0, 100], speed: 7 }
    const doc = lineToDoc(line)
    expect(doc.speed).toBe(7)
    expect(lineFromDoc(doc).speed).toBe(7)
    expect(lineToDoc({ tee: [0, 0], banks: [], speed: 12 }).speed).toBeUndefined()
  })
  it('rejects an invalid speed in a shared line', () => {
    const base = { tee: { x: 0, y: 0 }, banks: [] }
    expect(sharedLineError(null, { ...base, speed: 4 })).toBe('')
    expect(sharedLineError(null, { ...base, speed: 2.5 })).toMatch(/Stärke/)
    expect(sharedLineError(null, { ...base, speed: 11 })).toMatch(/Stärke/)
  })
  it('keeps a device-only strength', () => {
    const s = mem()
    saveSpeedLocal(3, 8, s)
    expect(loadSpeedLocal(3, s)).toEqual({ speed: 8 })
    saveSpeedLocal(3, 42, s)
    expect(loadSpeedLocal(3, s)).toEqual({ speed: 8 })
    clearSpeedLocal(3, s)
    expect(loadSpeedLocal(3, s)).toBeNull()
  })
  it('all 18 bundled scenes have a rough default 1..10', async () => {
    const mods = import.meta.glob('../src/data/holeScenes/*.json')
    const files = Object.keys(mods)
    expect(files.length).toBe(18)
    for (const k of files) {
      const m = await mods[k]()
      const sc = m.default || m
      if (sc.line.unsolved) { expect(sc.line.speed, k).toBeUndefined(); continue } // no suggestion -> no strength
      expect(isSpeed(sc.line.speed), k).toBe(true)
      expect(sc.line.speedRough, k).toBe(true)
    }
  })
  it('recommends a stronger value for long lines with banks', () => {
    const scene = { surface: { outline: [[-100, -50], [100, -50], [100, 1050], [-100, 1050]] }, obstacles: [], features: [] }
    const short = suggestSpeed(scene, { tee: [0, 0], banks: [], hole: [0, 150] })
    const long = suggestSpeed(scene, { tee: [0, 0], banks: [[-90, 500]], hole: [0, 1000] })
    expect(short).toBeLessThan(long)
    expect(isSpeed(short) && isSpeed(long)).toBe(true)
  })
})
