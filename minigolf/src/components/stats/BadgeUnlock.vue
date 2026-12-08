<template>
  <Teleport to="body">
    <transition name="fade">
      <div
        v-if="result && hasNews"
        class="fixed inset-0 z-50 grid place-items-center bg-black/70 backdrop-blur-sm px-5"
        role="dialog"
        aria-modal="true"
        aria-labelledby="unlock-title"
        @click.self="close"
      >
        <div class="sheet glass !bg-[#0c1d13]/95 w-full max-w-sm p-6 text-center">
          <p class="kicker">{{ kicker }}</p>
          <h2 id="unlock-title" class="font-display text-3xl font-bold mt-1">{{ title }}</h2>

          <div v-if="result.newBest" class="mt-4 rounded-2xl bg-mint/15 ring-1 ring-mint/40 px-4 py-3">
            <p class="font-display text-lg font-bold text-mint">🚀 Neuer persönlicher Bestwert!</p>
            <p v-if="result.prevBest" class="text-sm text-white/60">Bisher: {{ result.prevBest }} Schläge</p>
          </div>
          <p v-if="result.holeRecords.length" class="mt-3 text-sm text-white/70">
            Neuer Bahn-Rekord auf Bahn {{ result.holeRecords.join(', ') }}
          </p>

          <ul v-if="result.newBadges.length" class="mt-5 flex flex-wrap justify-center gap-3">
            <li
              v-for="(b, i) in result.newBadges"
              :key="b.id"
              class="medal"
              :style="{ animationDelay: `${0.15 + i * 0.18}s` }"
            >
              <span class="ico" aria-hidden="true">{{ b.icon }}</span>
              <span class="t">{{ b.title }}</span>
              <span v-if="b.tierName" class="tier">{{ b.tierName }}</span>
              <span class="d">{{ b.desc }}</span>
            </li>
          </ul>

          <div class="mt-6 grid grid-cols-2 gap-2">
            <button type="button" class="btn btn-ghost" @click="close">Schliessen</button>
            <router-link
              :to="{ path: '/statistik', query: { tab: 'badges', neu: result.newBadges.map((b) => b.id).join(',') || undefined } }"
              class="btn btn-sun"
              @click="close"
            >Ansehen</router-link>
          </div>
        </div>
      </div>
    </transition>
  </Teleport>
</template>

<script setup>
import { computed, watch } from 'vue'

const props = defineProps({ result: { type: Object, default: null } })
const emit = defineEmits(['close'])

const hasNews = computed(
  () => props.result && (props.result.newBadges.length || props.result.newBest || props.result.holeRecords.length),
)
const kicker = computed(() => (props.result?.newBadges.length ? 'Freigeschaltet' : 'Stark gespielt'))
const title = computed(() => {
  const n = props.result?.newBadges.length || 0
  if (n > 1) return `${n} neue Abzeichen!`
  if (n === 1) return 'Neues Abzeichen!'
  return props.result?.newBest ? 'Bestwert!' : 'Neuer Rekord!'
})

const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

watch(hasNews, async (v) => {
  if (!v || reduced()) return
  const { default: confetti } = await import('canvas-confetti')
  confetti({
    particleCount: 90,
    spread: 75,
    startVelocity: 38,
    origin: { y: 0.45 },
    zIndex: 60,
    colors: ['#ffd23f', '#3ddc97', '#e5322b', '#ffffff'],
  })
}, { immediate: true })

function close() {
  emit('close')
}
</script>

<style scoped>
@reference "../../style.css";
.sheet { animation: sheet-in 0.45s cubic-bezier(0.2, 1.3, 0.4, 1) both; }
.medal {
  @apply w-28 flex flex-col items-center rounded-2xl bg-gradient-to-b from-sun/25 to-sun/5 ring-1 ring-sun/50 px-2 py-3;
  animation: medal-in 0.7s cubic-bezier(0.2, 1.5, 0.4, 1) both;
}
.medal .ico { @apply text-4xl leading-none; animation: shine 2.4s ease-in-out 0.9s infinite; }
.medal .t { @apply mt-2 font-display text-sm font-bold; }
.medal .tier { @apply text-[10px] font-bold uppercase tracking-wider text-sun; }
.medal .d { @apply text-[10px] text-white/55 leading-snug; }
@keyframes sheet-in {
  from { transform: translateY(24px) scale(0.94); opacity: 0; }
  to { transform: none; opacity: 1; }
}
@keyframes medal-in {
  0% { transform: scale(0.2) rotate(-25deg); opacity: 0; }
  70% { transform: scale(1.12) rotate(4deg); opacity: 1; }
  100% { transform: scale(1) rotate(0); }
}
@keyframes shine {
  0%, 100% { transform: scale(1); filter: drop-shadow(0 0 0 rgba(255, 210, 63, 0)); }
  50% { transform: scale(1.08); filter: drop-shadow(0 0 10px rgba(255, 210, 63, 0.7)); }
}
@media (prefers-reduced-motion: reduce) {
  .sheet, .medal, .medal .ico { animation: none !important; }
}
.fade-enter-active, .fade-leave-active { transition: opacity 0.25s; }
.fade-enter-from, .fade-leave-to { opacity: 0; }
</style>
