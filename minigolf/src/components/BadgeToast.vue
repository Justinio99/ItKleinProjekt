<template>
  <Teleport to="body">
    <transition name="toast">
      <div
        v-if="current"
        class="fixed inset-x-3 z-[62] mx-auto max-w-md"
        :style="{ top: 'calc(env(safe-area-inset-top, 0px) + 0.75rem)' }"
        role="status"
        aria-live="polite"
        data-testid="badge-toast"
      >
        <div class="toast glass !bg-[#0c1d13]/95 flex items-center gap-3 p-3 pr-2">
          <div class="icons" aria-hidden="true">
            <span v-for="b in current.slice(0, 2)" :key="b.id" class="ico">{{ b.icon }}</span>
          </div>
          <div class="min-w-0 flex-1">
            <p class="kicker !text-sun">{{ kicker }}</p>
            <p class="font-display text-base font-bold leading-tight">{{ title }}</p>
            <p v-if="subtitle" class="line-clamp-2 text-xs leading-snug text-white/60">{{ subtitle }}</p>
            <router-link
              :to="{ path: '/statistik', query: { tab: 'badges', neu: current.map((b) => b.id).join(',') } }"
              class="mt-1 inline-flex items-center gap-0.5 text-sm font-bold text-sun"
              @click="dismiss"
            >Ansehen <AppIcon name="right" :size="14" /></router-link>
          </div>
          <button type="button" class="icon-btn !h-8 !w-8 self-start" aria-label="Schliessen" @click="dismiss">
            <AppIcon name="x" :size="16" />
          </button>
        </div>
      </div>
    </transition>
  </Teleport>
</template>

<script setup>
// Celebratory toast for freshly unlocked badges (or new tiers). Several unlocks are grouped.
// It never interrupts a running game: while the scorecard is open the queue just waits.
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import AppIcon from './AppIcon.vue'
import { useBadgesStore } from '../stores/badges'

const route = useRoute()
const store = useBadgesStore()
// Scorecard of a local or shared game: "play" / "live-play".
const blocked = computed(() => ['play', 'live-play'].includes(route.name))

const current = ref(null) // announcements currently on screen
let timer = null

const kicker = computed(() => {
  const l = current.value
  if (!l) return ''
  return l.every((b) => b.tiered && b.level > 1) ? 'Neue Stufe' : l.length > 1 ? 'Freigeschaltet' : 'Neues Abzeichen'
})
const title = computed(() => {
  const l = current.value
  if (!l) return ''
  return l.length > 1 ? `${l.length} neue Abzeichen!` : l[0].title
})
const subtitle = computed(() => {
  const l = current.value
  if (!l) return ''
  if (l.length > 1) return l.map((b) => b.title).join(' · ')
  return l[0].tierName ? `${l[0].tierName} · ${l[0].desc}` : l[0].desc
})

function show() {
  if (current.value || blocked.value || !store.queue.length) return
  const list = [...store.queue]
  current.value = list
  store.markAnnounced(list)
  celebrate()
  clearTimeout(timer)
  timer = setTimeout(dismiss, 8000)
}
function dismiss() {
  clearTimeout(timer)
  current.value = null
  // more may have been queued while the toast was visible
  setTimeout(show, 400)
}

async function celebrate() {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
  try {
    const { default: confetti } = await import('canvas-confetti')
    confetti({
      particleCount: 45,
      spread: 70,
      startVelocity: 30,
      origin: { y: 0.12 },
      zIndex: 60,
      colors: ['#ffd23f', '#3ddc97', '#e5322b', '#ffffff'],
    })
  } catch {
    /* decoration only */
  }
}

// Wait a moment after navigation so the toast does not flash in during page transitions.
watch(
  [() => store.queue.length, blocked],
  () => setTimeout(show, 500),
  { immediate: true },
)
onBeforeUnmount(() => clearTimeout(timer))
</script>

<style scoped>
@reference "../style.css";
.toast { animation: pop 0.5s cubic-bezier(0.2, 1.3, 0.4, 1) both; }
.icons { @apply flex -space-x-3 shrink-0; }
.ico {
  @apply grid h-12 w-12 place-items-center rounded-full bg-gradient-to-b from-sun/35 to-sun/10 ring-1 ring-sun/50 text-2xl;
}
.toast-enter-active, .toast-leave-active { transition: opacity 0.25s, transform 0.25s; }
.toast-enter-from, .toast-leave-to { opacity: 0; transform: translateY(-14px); }
@keyframes pop { from { transform: scale(0.92); } to { transform: none; } }
@media (prefers-reduced-motion: reduce) { .toast { animation: none; } }
</style>
