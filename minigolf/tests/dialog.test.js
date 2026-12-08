import { beforeEach, describe, expect, it, vi } from 'vitest'

const fire = vi.fn()
const getInput = vi.fn()
vi.mock('sweetalert2/dist/sweetalert2.esm.js', () => ({ default: { fire, getInput } }))
vi.mock('sweetalert2/dist/sweetalert2.css', () => ({}))
vi.mock('../src/lib/dialog.css', () => ({}))

const { confirmDialog, alertDialog, promptDialog } = await import('../src/lib/dialog')

const lastOpts = () => fire.mock.calls.at(-1)[0]

beforeEach(() => {
  fire.mockReset()
  getInput.mockReset()
})

describe('confirmDialog', () => {
  it('resolves true when confirmed', async () => {
    fire.mockResolvedValue({ isConfirmed: true, isDismissed: false })
    await expect(confirmDialog({ text: 'Weiter?' })).resolves.toBe(true)
  })

  it('resolves false when cancelled / dismissed', async () => {
    fire.mockResolvedValue({ isConfirmed: false, isDismissed: true, dismiss: 'cancel' })
    await expect(confirmDialog({ text: 'Weiter?' })).resolves.toBe(false)
  })

  it('shows a single message as plain-text title with German defaults', async () => {
    fire.mockResolvedValue({ isConfirmed: false })
    await confirmDialog({ text: '<b>Spiel</b> löschen?' })
    const o = lastOpts()
    expect(o.titleText).toBe('<b>Spiel</b> löschen?')
    expect(o.title).toBeUndefined()
    expect(o.text).toBeUndefined()
    expect(o.confirmButtonText).toBe('Bestätigen')
    expect(o.cancelButtonText).toBe('Abbrechen')
    expect(o.showCancelButton).toBe(true)
    expect(o.reverseButtons).toBe(true)
    expect(o.buttonsStyling).toBe(false)
    expect(o.customClass.confirmButton).toContain('btn-sun')
  })

  it('uses a red confirm button and focuses cancel for danger confirms', async () => {
    fire.mockResolvedValue({ isConfirmed: false })
    await confirmDialog({ title: 'Löschen?', text: 'Alles weg.', danger: true, confirmText: 'Löschen' })
    const o = lastOpts()
    expect(o.titleText).toBe('Löschen?')
    expect(o.text).toBe('Alles weg.')
    expect(o.confirmButtonText).toBe('Löschen')
    expect(o.focusCancel).toBe(true)
    expect(o.customClass.confirmButton).toContain('btn-primary')
    expect(o.customClass.popup).toContain('mc-dlg-danger')
  })
})

describe('alertDialog', () => {
  it('shows one OK button and passes a valid icon', async () => {
    fire.mockResolvedValue({ isConfirmed: true })
    await alertDialog({ text: 'Gespeichert.', icon: 'success' })
    const o = lastOpts()
    expect(o.showCancelButton).toBe(false)
    expect(o.confirmButtonText).toBe('OK')
    expect(o.icon).toBe('success')
  })

  it('ignores unknown icons', async () => {
    fire.mockResolvedValue({ isConfirmed: true })
    await alertDialog({ text: 'x', icon: 'bogus' })
    expect(lastOpts().icon).toBeUndefined()
  })
})

describe('promptDialog', () => {
  it('returns the entered value when confirmed', async () => {
    fire.mockResolvedValue({ isConfirmed: true, value: 'Anna' })
    await expect(promptDialog({ text: 'Name:', value: 'A' })).resolves.toBe('Anna')
    expect(lastOpts().inputValue).toBe('A')
  })

  it('returns null when cancelled', async () => {
    fire.mockResolvedValue({ isConfirmed: false, isDismissed: true })
    await expect(promptDialog({ text: 'Name:' })).resolves.toBeNull()
  })

  it('makes the input readonly for copy-link fallbacks', async () => {
    fire.mockResolvedValue({ isConfirmed: true, value: 'https://x' })
    await promptDialog({ text: 'Link kopieren:', value: 'https://x', readonly: true })
    const o = lastOpts()
    expect(o.inputAttributes.readonly).toBe('readonly')
    expect(o.showCancelButton).toBe(false)
  })
})
