<template>
  <transition name="lbs" appear>
    <div class="lbs-backdrop" role="dialog" aria-modal="true" aria-label="Live-Rangliste teilen" @click.self="$emit('close')" @keydown.esc="$emit('close')">
      <div ref="sheet" class="lbs-sheet" tabindex="-1">
        <div class="flex items-center justify-between">
          <h2 class="font-display text-lg font-bold">Live-Rangliste teilen</h2>
          <button type="button" class="icon-btn !h-9 !w-9" aria-label="Schliessen" @click="$emit('close')">
            <AppIcon name="x" :size="18" />
          </button>
        </div>
        <p class="mt-1 text-xs text-white/55">«{{ name }}» – Zuschauer sehen die Rangliste live auf dem Handy.</p>

        <div class="seg mt-3" role="tablist" aria-label="Link-Art">
          <button type="button" class="seg-btn" :class="{ on: !tv }" @click="tv = false">Handy</button>
          <button type="button" class="seg-btn" :class="{ on: tv }" @click="tv = true">Bildschirm (TV)</button>
        </div>

        <div class="mt-3 grid place-items-center">
          <img v-if="qr" :src="qr" alt="QR-Code zur Live-Rangliste" class="h-52 w-52 rounded-2xl bg-white p-2" />
          <div v-else class="h-52 w-52 rounded-2xl bg-white/10 animate-pulse"></div>
        </div>
        <p class="mt-2 break-all text-center text-[11px] text-white/45">{{ url }}</p>
        <p class="mt-2 text-center text-xs text-white/50">
          <template v-if="tv">Öffnet direkt den Bildschirm-Modus. Auf dem TV muss ein Konto angemeldet sein.</template>
          <template v-else>Zum Ansehen ist eine Anmeldung nötig (Klub-Mitglieder).</template>
        </p>

        <div class="mt-3 grid grid-cols-2 gap-2">
          <button type="button" class="btn btn-ghost" @click="copy">
            <AppIcon :name="copied ? 'check' : 'copy'" :size="18" /> {{ copied ? 'Kopiert' : 'Link kopieren' }}
          </button>
          <button type="button" class="btn btn-sun" @click="share">
            <AppIcon name="share" :size="18" /> Teilen
          </button>
        </div>
      </div>
    </div>
  </transition>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import AppIcon from './AppIcon.vue'
import { liveBoardUrl, qrDataUrl } from '../lib/liveLink'
import { promptDialog } from '../lib/dialog'
import { track } from '../lib/analytics'

const props = defineProps({
  tournamentId: { type: String, required: true },
  name: { type: String, default: '' },
})
defineEmits(['close'])

const tv = ref(false)
const qr = ref('')
const copied = ref(false)
const sheet = ref(null)
const url = computed(() => liveBoardUrl(props.tournamentId, { tv: tv.value }))

async function render() {
  qr.value = ''
  try {
    qr.value = await qrDataUrl(url.value)
  } catch {
    qr.value = ''
  }
}
onMounted(() => {
  sheet.value?.focus()
  render()
})
watch(tv, render)

async function copy() {
  try {
    await navigator.clipboard.writeText(url.value)
  } catch {
    await promptDialog({ text: 'Link kopieren:', value: url.value, readonly: true })
  }
  copied.value = true
  track('live_board_share', { method: 'copy', kind: tv.value ? 'tv' : 'phone' })
  setTimeout(() => (copied.value = false), 2000)
}
async function share() {
  try {
    if (navigator.share) {
      await navigator.share({ title: 'Minigolf Bern-Waldau', text: `Live-Rangliste: ${props.name}`, url: url.value })
      track('live_board_share', { method: 'native', kind: tv.value ? 'tv' : 'phone' })
      return
    }
  } catch {
    return // cancelled
  }
  await copy()
}
</script>

<style scoped>
@reference "../style.css";
.lbs-backdrop {
  @apply fixed inset-0 z-[70] flex items-end justify-center;
  background: rgba(2, 6, 4, 0.72);
  backdrop-filter: blur(6px);
}
.lbs-sheet {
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
  .lbs-backdrop { @apply items-center p-4; }
  .lbs-sheet { border-radius: 1.75rem; }
}
.seg { @apply inline-flex rounded-full bg-white/8 ring-1 ring-white/10 p-1; }
.seg-btn { @apply rounded-full px-4 py-1.5 text-sm font-bold text-white/60 transition; }
.seg-btn.on { @apply bg-white/15 text-white; }
.lbs-enter-active, .lbs-leave-active { transition: opacity 0.2s ease; }
.lbs-enter-from, .lbs-leave-to { opacity: 0; }
</style>
