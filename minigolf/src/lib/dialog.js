/**
 * App-styled modal dialogs based on SweetAlert2. They replace the browser-native
 * window.confirm() / alert() / prompt(), which look out of place in the redesign and can't be styled.
 *
 * SweetAlert2 (JS + CSS) is loaded lazily on the first dialog, so it stays out of the main bundle.
 *
 *   if (!(await confirmDialog({ text: 'Spiel löschen?', danger: true }))) return
 *   await alertDialog({ text: 'Gespeichert.', icon: 'success' })
 *   const value = await promptDialog({ text: 'Name:', value: 'Anna' }) // string | null
 *
 * If only `text` is given it is shown as the (bold) title, like the single message of a native
 * confirm(). Pass `title` + `text` for a heading with a description.
 */

let swalPromise = null

function loadSwal() {
  if (!swalPromise) {
    swalPromise = Promise.all([
      import('sweetalert2/dist/sweetalert2.esm.js'),
      import('sweetalert2/dist/sweetalert2.css'),
      import('./dialog.css'),
    ]).then(([mod]) => mod.default)
  }
  return swalPromise
}

const ICONS = ['success', 'error', 'warning', 'info', 'question']

// While an element is in (native) fullscreen, dialogs appended to <body> are not visible: they are
// appended to the fullscreen element instead.
function dialogTarget() {
  if (typeof document === 'undefined') return undefined
  return document.fullscreenElement || undefined
}

function baseOptions() {
  return {
    ...(dialogTarget() ? { target: dialogTarget() } : {}),
    buttonsStyling: false,
    heightAuto: false, // don't touch <html>/<body> height (breaks dvh layouts)
    scrollbarPadding: false,
    returnFocus: true,
    customClass: {
      container: 'mc-dlg-container',
      popup: 'mc-dlg',
      title: 'mc-dlg-title',
      htmlContainer: 'mc-dlg-text',
      icon: 'mc-dlg-icon',
      input: 'mc-dlg-input',
      actions: 'mc-dlg-actions',
      confirmButton: 'btn mc-dlg-btn mc-dlg-confirm',
      cancelButton: 'btn btn-ghost mc-dlg-btn mc-dlg-cancel',
    },
  }
}

function texts({ title, text }) {
  // titleText / text are inserted as plain text (the `title` option would parse HTML).
  if (title) return { titleText: String(title), text: text != null ? String(text) : undefined }
  return { titleText: text != null ? String(text) : '', text: undefined }
}

/**
 * Confirmation dialog. Resolves to true when confirmed, false on cancel / Esc / backdrop click.
 * @param {{ title?: string, text?: string, confirmText?: string, cancelText?: string, danger?: boolean, icon?: string|null }} [opts]
 *   danger: red confirm button (deleting, rejecting, …) and initial focus on "Abbrechen".
 * @returns {Promise<boolean>}
 */
export async function confirmDialog(opts = {}) {
  const { confirmText = 'Bestätigen', cancelText = 'Abbrechen', danger = false } = opts
  const Swal = await loadSwal()
  const base = baseOptions()
  const result = await Swal.fire({
    ...base,
    ...texts(opts),
    icon: opts.icon && ICONS.includes(opts.icon) ? opts.icon : undefined,
    showCancelButton: true,
    confirmButtonText: confirmText,
    cancelButtonText: cancelText,
    reverseButtons: true, // Abbrechen left, confirm right (as in native dialogs)
    focusCancel: danger,
    customClass: {
      ...base.customClass,
      popup: `mc-dlg ${danger ? 'mc-dlg-danger' : 'mc-dlg-normal'}`,
      confirmButton: `btn mc-dlg-btn mc-dlg-confirm ${danger ? 'btn-primary' : 'btn-sun'}`,
    },
  })
  return result.isConfirmed === true
}

/**
 * Notice dialog with a single OK button.
 * @param {{ title?: string, text?: string, icon?: 'success'|'error'|'warning'|'info'|'question', confirmText?: string }} [opts]
 * @returns {Promise<void>}
 */
export async function alertDialog(opts = {}) {
  const { confirmText = 'OK' } = opts
  const Swal = await loadSwal()
  const base = baseOptions()
  await Swal.fire({
    ...base,
    ...texts(opts),
    icon: opts.icon && ICONS.includes(opts.icon) ? opts.icon : undefined,
    showCancelButton: false,
    confirmButtonText: confirmText,
    customClass: {
      ...base.customClass,
      popup: 'mc-dlg mc-dlg-normal mc-dlg-alert',
      confirmButton: 'btn btn-sun mc-dlg-btn mc-dlg-confirm',
    },
  })
}

/**
 * Input dialog. Resolves to the entered string (confirmed) or null (cancelled), like prompt().
 * @param {{ title?: string, text?: string, value?: string, placeholder?: string, confirmText?: string, cancelText?: string, readonly?: boolean, inputAttributes?: Record<string,string>, danger?: boolean, validate?: (value: string) => string }} [opts]
 *   danger: red confirm button. validate: returns an error text (dialog stays open) or '' when the input is fine.
 * @returns {Promise<string|null>}
 */
export async function promptDialog(opts = {}) {
  const { value = '', placeholder, confirmText = 'OK', cancelText = 'Abbrechen', readonly = false, danger = false, validate } = opts
  const Swal = await loadSwal()
  const base = baseOptions()
  const result = await Swal.fire({
    ...base,
    ...texts(opts),
    input: 'text',
    inputValue: value,
    inputPlaceholder: placeholder,
    inputAttributes: {
      autocapitalize: 'off',
      autocorrect: 'off',
      spellcheck: 'false',
      ...(readonly ? { readonly: 'readonly' } : {}),
      ...(opts.inputAttributes || {}),
    },
    showCancelButton: !readonly,
    confirmButtonText: confirmText,
    cancelButtonText: cancelText,
    reverseButtons: true,
    inputValidator: validate ? (v) => validate(String(v ?? '')) || undefined : undefined,
    didOpen: () => {
      const input = Swal.getInput()
      if (input) {
        input.focus()
        input.select()
      }
    },
    customClass: {
      ...base.customClass,
      popup: `mc-dlg ${danger ? 'mc-dlg-danger' : 'mc-dlg-normal'} mc-dlg-prompt`,
      confirmButton: `btn ${danger ? 'btn-primary' : 'btn-sun'} mc-dlg-btn mc-dlg-confirm`,
    },
  })
  if (!result.isConfirmed) return null
  return typeof result.value === 'string' ? result.value : ''
}
