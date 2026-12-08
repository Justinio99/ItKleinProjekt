<template>
  <Teleport to="body">
    <transition name="share" appear>
      <div class="share-backdrop" @click.self="close">
        <div
          ref="sheetEl"
          class="share-sheet"
          role="dialog"
          aria-modal="true"
          aria-labelledby="share-title"
          tabindex="-1"
          @keydown.esc="close"
        >
          <div class="flex items-center justify-between gap-3">
            <h2 id="share-title" class="font-display text-xl font-bold">Ergebnis teilen</h2>
            <button type="button" class="icon-btn !h-10 !w-10" aria-label="Schliessen" @click="close">
              <AppIcon name="x" :size="18" />
            </button>
          </div>

          <!-- Format + options -->
          <div class="mt-3 flex items-center justify-between gap-2 flex-wrap">
            <div class="seg" role="radiogroup" aria-label="Bildformat">
              <button
                v-for="f in formats"
                :key="f.key"
                type="button"
                role="radio"
                :aria-checked="format === f.key"
                class="seg-btn"
                :class="{ 'seg-on': format === f.key }"
                @click="format = f.key"
              >{{ f.label }}</button>
            </div>
            <label v-if="hasAces" class="toggle">
              <input v-model="showAces" type="checkbox" class="sr-only" />
              <span class="switch" :class="{ on: showAces }" aria-hidden="true"><i></i></span>
              <span>Hole-in-One zeigen</span>
            </label>
          </div>

          <!-- Preview -->
          <div class="preview mt-3">
            <img
              v-if="previewUrl"
              :src="previewUrl"
              :alt="`Vorschau: Rangliste Minigolf Bern-Waldau, ${formats.find((f) => f.key === format)?.label}`"
              class="preview-img"
              :class="{ stale: rendering }"
            />
            <div v-if="rendering && !previewUrl" class="preview-loading">
              <span class="spinner" aria-hidden="true"></span>
              <span>Bild wird erstellt…</span>
            </div>
            <p v-if="error" class="preview-loading text-brand">{{ error }}</p>
          </div>

          <p v-if="status" class="mt-2 text-center text-sm text-mint" role="status">{{ status }}</p>

          <div class="mt-3 grid gap-2" :class="nativeShare ? 'grid-cols-2' : 'grid-cols-1'">
            <button type="button" class="btn btn-ghost" :disabled="!blob || rendering" @click="download">
              <AppIcon name="download" :size="20" /> Speichern
            </button>
            <button v-if="nativeShare" type="button" class="btn btn-sun" :disabled="!blob || rendering" @click="share">
              <AppIcon name="share" :size="20" /> Teilen
            </button>
          </div>
          <p v-if="!nativeShare" class="mt-2 text-center text-xs text-white/45">
            Dein Browser kann Bilder nicht direkt teilen. Speichere das Bild und teile es danach z.&nbsp;B. per WhatsApp.
          </p>
        </div>
      </div>
    </transition>
  </Teleport>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import AppIcon from './AppIcon.vue'
import { track } from '../lib/analytics'
import { trackFeature } from '../stores/badges'

const props = defineProps({
  ranking: { type: Array, required: true },
  complete: { type: Boolean, default: true },
  /** True when the ranking shows Netto scores (handicap mode). */
  net: { type: Boolean, default: false },
  /** ISO timestamp when the game was started (null for older saved games -> today). */
  date: { type: String, default: null },
})

const gameDate = computed(() => {
  const d = props.date ? new Date(props.date) : null
  return d && !Number.isNaN(d.getTime()) ? d : new Date()
})
const emit = defineEmits(['close'])

const formats = [
  { key: 'portrait', label: 'Hochformat 4:5' },
  { key: 'square', label: 'Quadrat 1:1' },
]
const format = ref('portrait')
const showAces = ref(true)
const rendering = ref(false)
const error = ref('')
const status = ref('')
const previewUrl = ref('')
const blob = ref(null)
const nativeShare = ref(false)
const sheetEl = ref(null)

let lib = null
let renderToken = 0
let previousFocus = null
let previousOverflow = ''

const hasAces = ref(false)

async function render() {
  const token = ++renderToken
  rendering.value = true
  error.value = ''
  status.value = ''
  try {
    if (!lib) {
      lib = await import('../lib/shareImage')
      hasAces.value = lib.collectAces(props.ranking).length > 0
    }
    const canvas = await lib.renderShareCanvas({
      ranking: props.ranking,
      format: format.value,
      complete: props.complete,
      showAces: showAces.value,
      net: props.net,
      date: gameDate.value,
    })
    const b = await lib.canvasToBlob(canvas)
    if (token !== renderToken) return
    if (previewUrl.value) URL.revokeObjectURL(previewUrl.value)
    blob.value = b
    previewUrl.value = URL.createObjectURL(b)
    const file = new File([b], lib.shareFileName(format.value, gameDate.value), { type: 'image/png' })
    nativeShare.value = lib.canShareFiles(file)
  } catch (err) {
    if (token === renderToken) error.value = 'Das Bild konnte nicht erstellt werden.'
    console.error(err)
  } finally {
    if (token === renderToken) rendering.value = false
  }
}

watch([format, showAces], render)

function triggerDownload(file) {
  const url = URL.createObjectURL(file)
  const a = document.createElement('a')
  a.href = url
  a.download = file.name
  a.rel = 'noopener'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}

function download() {
  if (!blob.value || !lib) return
  triggerDownload(new File([blob.value], lib.shareFileName(format.value, gameDate.value), { type: 'image/png' }))
  status.value = 'Bild gespeichert.'
  track('share_result', { method: 'download' })
  trackFeature('share_image')
}

async function share() {
  if (!blob.value || !lib) return
  const file = new File([blob.value], lib.shareFileName(format.value, gameDate.value), { type: 'image/png' })
  try {
    await navigator.share({ files: [file], title: 'Minigolf Bern-Waldau – Rangliste' })
    status.value = 'Geteilt.'
    track('share_result', { method: 'share' })
    trackFeature('share_image')
  } catch (err) {
    if (err?.name === 'AbortError') return // user closed the share dialog
    triggerDownload(file)
    status.value = 'Teilen nicht möglich – Bild wurde gespeichert.'
    track('share_result', { method: 'download' })
    trackFeature('share_image')
  }
}

function close() {
  emit('close')
}

onMounted(async () => {
  previousFocus = document.activeElement
  previousOverflow = document.body.style.overflow
  document.body.style.overflow = 'hidden'
  render()
  await nextTick()
  sheetEl.value?.focus()
})

onBeforeUnmount(() => {
  document.body.style.overflow = previousOverflow
  if (previewUrl.value) URL.revokeObjectURL(previewUrl.value)
  if (previousFocus && typeof previousFocus.focus === 'function') previousFocus.focus()
})
</script>

<style scoped>
@reference "../style.css";

.share-backdrop {
  position: fixed;
  inset: 0;
  z-index: 80;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  background: rgba(2, 6, 4, 0.72);
  backdrop-filter: blur(6px);
  -webkit-backdrop-filter: blur(6px);
}
.share-sheet {
  width: 100%;
  max-width: 30rem;
  max-height: 96dvh;
  overflow-y: auto;
  padding: 1rem 1rem max(1rem, env(safe-area-inset-bottom, 0px));
  border-radius: 1.75rem 1.75rem 0 0;
  background: linear-gradient(180deg, #0f2417, #07120b);
  box-shadow: 0 -20px 60px rgba(0, 0, 0, 0.6), inset 0 1px 0 rgba(255, 255, 255, 0.12);
  outline: none;
}
@media (min-width: 640px) {
  .share-backdrop { align-items: center; padding: 1rem; }
  .share-sheet { border-radius: 1.75rem; }
}

.seg {
  @apply inline-flex rounded-full bg-white/8 ring-1 ring-white/10 p-1;
}
.seg-btn {
  @apply rounded-full px-3.5 py-1.5 text-sm font-bold text-white/60 transition;
}
.seg-on { @apply bg-sun text-ink; }

.toggle {
  @apply inline-flex items-center gap-2 text-sm font-bold text-white/75 cursor-pointer select-none;
}
.switch {
  width: 38px;
  height: 22px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.15);
  position: relative;
  transition: background 0.2s;
}
.switch i {
  position: absolute;
  top: 3px;
  left: 3px;
  width: 16px;
  height: 16px;
  border-radius: 999px;
  background: #fff;
  transition: transform 0.2s;
}
.switch.on { background: #3ddc97; }
.switch.on i { transform: translateX(16px); }
.toggle:has(input:focus-visible) .switch { outline: 2px solid #ffd23f; outline-offset: 2px; }

.preview {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 40dvh;
  max-height: 60dvh;
  border-radius: 1.25rem;
  background: rgba(0, 0, 0, 0.35);
  overflow: hidden;
  position: relative;
}
.preview-img {
  display: block;
  max-height: 60dvh;
  max-width: 100%;
  width: auto;
  height: auto;
  object-fit: contain;
  border-radius: 0.9rem;
  box-shadow: 0 12px 40px rgba(0, 0, 0, 0.5);
  transition: opacity 0.2s;
}
.preview-img.stale { opacity: 0.55; }
.preview-loading {
  @apply flex items-center gap-2 text-sm text-white/70 p-6;
}
.spinner {
  width: 18px;
  height: 18px;
  border-radius: 999px;
  border: 2px solid rgba(255, 255, 255, 0.2);
  border-top-color: #ffd23f;
  animation: spin 0.8s linear infinite;
}
@keyframes spin { to { transform: rotate(360deg); } }

.share-enter-active,
.share-leave-active { transition: opacity 0.22s ease; }
.share-enter-active .share-sheet,
.share-leave-active .share-sheet { transition: transform 0.28s cubic-bezier(0.2, 0.8, 0.2, 1); }
.share-enter-from,
.share-leave-to { opacity: 0; }
.share-enter-from .share-sheet,
.share-leave-to .share-sheet { transform: translateY(40px); }
</style>
