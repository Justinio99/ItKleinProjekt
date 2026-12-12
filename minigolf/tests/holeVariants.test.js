import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  clearVariantsLocal, DEFAULT_VARIANT_NAME, lineToDoc, loadScene, newVariantId, saveVariantsLocal, sceneWithVariant, VARIANT_MAX, variantNameError,
  variantsError, variantsToDocs,
} from '../src/lib/holeScene'
import { lineFromScene } from '../src/lib/holeLine'
import bahn1 from '../public/hole-videos/bahn1-line.json'

const memStorage = () => {
  const m = new Map()
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }
}
afterEach(() => vi.unstubAllGlobals())

async function base() {
  return loadScene(1, undefined, { ignoreLocal: true })
}
const doc = (scene, over = {}, speed = 5) => ({ ...lineToDoc({ ...scene.line, example: false }), speed, ...over })
const variant = (id, name, line) => ({ id, name, line })

describe('line variants: validation', () => {
  it('name rules', () => {
    expect(variantNameError('Sicher')).toBe('')
    expect(variantNameError('   ')).toMatch(/leer/)
    expect(variantNameError('x'.repeat(21))).toMatch(/20/)
    expect(variantNameError('sicher', ['Sicher'])).toMatch(/schon/)
  })
  it('1..4 variants, unique ids, strength 1–10 required, valid lines', async () => {
    const s = await base()
    const d = doc(s)
    expect(variantsError(s, [variant('standard', 'Standard', d)])).toBe('')
    expect(variantsError(s, [])).toMatch(/Mindestens/)
    const five = Array.from({ length: VARIANT_MAX + 1 }, (_, i) => variant(`v${i}`, `V${i}`, d))
    expect(variantsError(s, five)).toMatch(/Höchstens 4/)
    expect(variantsError(s, five.slice(0, 4))).toBe('')
    expect(variantsError(s, [variant('a', 'A', d), variant('a', 'B', d)])).toMatch(/Kennung/)
    expect(variantsError(s, [variant('A B', 'A', d)])).toMatch(/Kennung/)
    expect(variantsError(s, [variant('a', 'A', d), variant('b', 'a', d)])).toMatch(/schon/)
    expect(variantsError(s, [variant('a', 'A', { ...d, speed: undefined })])).toMatch(/Stärke fehlt/)
    expect(variantsError(s, [variant('a', 'A', { ...d, speed: 11 })])).toMatch(/Stärke fehlt/)
    expect(variantsError(s, [variant('a', 'A', { ...d, speed: 5.5 })])).toMatch(/Stärke fehlt/)
    expect(variantsError(s, [variant('a', 'A', { ...d, tee: { x: 99999, y: 0 } })])).toMatch(/Koordinaten/)
    expect(variantsError(s, [variant('a', ' A', d)])).not.toBe('')
  })
  it('new ids fit the rules pattern', () => {
    for (let i = 0; i < 50; i++) expect(newVariantId()).toMatch(/^[a-z0-9]{1,12}$/)
  })
})

describe('line variants: loading', () => {
  it('without variants the single line is the default variant «Standard»', async () => {
    const s = await base()
    expect(s.variants).toHaveLength(1)
    expect(s.variants[0]).toMatchObject({ id: 'standard', name: DEFAULT_VARIANT_NAME, isDefault: true })
    expect(s.variantId).toBe('standard')
    expect(s.variants[0].line).toBe(s.line)
    expect(sceneWithVariant(s, 'standard')).toBe(s)
  })
  it('shared variants: default first, each with its own line and strength', async () => {
    const s0 = await base()
    const a = doc(s0, {}, 6)
    const b = { ...doc(s0, {}, 3), tee: { x: -400, y: 6 } }
    const s = await loadScene(1, undefined, { ignoreLocal: true, shared: a, sharedVariants: [variant('std', 'Standard', a), variant('safe', 'Sicher', b)] })
    expect(s.lineSource).toBe('shared')
    expect(s.variants.map((v) => v.name)).toEqual(['Standard', 'Sicher'])
    expect(s.variantId).toBe('std')
    expect(s.speed).toBe(6)
    const t = sceneWithVariant(s, 'safe')
    expect(t.variantId).toBe('safe')
    expect(t.speed).toBe(3)
    expect(t.line.tee).toEqual([-400, 6])
    expect(sceneWithVariant(s, 'nope').variantId).toBe('std') // unknown id -> default
  })
  it('an invalid variant list is ignored (single shared line / default stays)', async () => {
    const s0 = await base()
    const a = doc(s0, {}, 6)
    const s = await loadScene(1, undefined, { ignoreLocal: true, shared: a, sharedVariants: [variant('a', 'A', { ...a, speed: undefined })] })
    expect(s.variants).toHaveLength(1)
    expect(s.lineSource).toBe('shared')
    expect(s.line.tee).toEqual([a.tee.x, a.tee.y])
  })
  it('this device\'s variants win over shared ones', async () => {
    vi.stubGlobal('localStorage', memStorage())
    const s0 = await base()
    const a = doc(s0, {}, 6)
    saveVariantsLocal(1, [variant('mine', 'Meine', { ...a, speed: 9 })])
    const s = await loadScene(1, undefined, { shared: a, sharedVariants: [variant('std', 'Standard', a), variant('x', 'X', a)] })
    expect(s.lineSource).toBe('local')
    expect(s.variants.map((v) => v.name)).toEqual(['Meine'])
    expect(s.speed).toBe(9)
    clearVariantsLocal(1)
    const t = await loadScene(1, undefined, { shared: a, sharedVariants: [variant('std', 'Standard', a), variant('x', 'X', a)] })
    expect(t.variants).toHaveLength(2)
  })
  it('variantsToDocs mirrors lines with strength and trims names', async () => {
    const s = await base()
    const docs = variantsToDocs([{ id: 'a', name: ' Sicher ', line: s.line, speed: 4 }])
    expect(docs[0]).toMatchObject({ id: 'a', name: 'Sicher' })
    expect(docs[0].line.speed).toBe(4)
    expect(docs[0].line.example).toBe(false)
    expect(JSON.stringify(docs)).not.toMatch(/\[\[/)
  })
})

describe('line variants: the video overlay follows the selected variant', () => {
  it('lineFromScene draws the chosen variant\'s path', async () => {
    const s0 = await base()
    const a = doc(s0, {}, 6)
    const b = { ...a, tee: { x: -300, y: 20 } }
    const s = await loadScene(1, undefined, { ignoreLocal: true, shared: a, sharedVariants: [variant('std', 'Standard', a), variant('alt', 'Alt', b)] })
    const d0 = lineFromScene(sceneWithVariant(s, 'std'), bahn1)
    const d1 = lineFromScene(sceneWithVariant(s, 'alt'), bahn1)
    expect(d0.line.points[0]).not.toEqual(d1.line.points[0])
    expect(d1.line.points.at(-1)[2]).toBe(d0.line.points.at(-1)[2]) // same clip window
  })
})
