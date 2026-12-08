<template>
  <transition name="tb">
    <div v-if="show" class="tm-banner" role="status">
      <AppIcon name="trophy" :size="18" class="text-sun shrink-0" />
      <span class="flex-1 min-w-0 text-xs leading-tight">
        <span class="block font-bold truncate">Turniermodus: {{ tstore.mode.name }}</span>
        <span class="block text-white/60 truncate">Trag dich als «{{ tstore.mode.displayName }}» ein.</span>
      </span>
      <button type="button" class="end" @click="end">Beenden</button>
    </div>
  </transition>
</template>

<script setup>
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import AppIcon from './AppIcon.vue'
import { useTournamentStore } from '../stores/tournament'
import { useGameStore } from '../stores/game'
import { confirmDialog } from '../lib/dialog'

const route = useRoute()
const tstore = useTournamentStore()
const game = useGameStore()
tstore.trackGame(game)
const show = computed(() => tstore.active && ['start', 'setup'].includes(route.name))

async function end() {
  const ok = await confirmDialog({
    text: 'Turniermodus beenden? Die Runde wird dann nicht automatisch eingereicht.',
    confirmText: 'Beenden',
  })
  if (ok) tstore.endMode()
}
</script>

<style scoped>
@reference "../style.css";
.tm-banner {
  @apply fixed left-3 right-3 z-30 mx-auto max-w-[34rem] flex items-center gap-3 rounded-2xl px-3.5 py-2.5
    bg-[#10261a]/95 ring-1 ring-sun/35 shadow-xl shadow-black/40 backdrop-blur-xl;
  bottom: calc(var(--tabbar) + 0.6rem);
}
.end {
  @apply rounded-full bg-white/10 ring-1 ring-white/15 px-3 py-1.5 text-[11px] font-bold;
}
.tb-enter-active, .tb-leave-active { transition: opacity 0.2s, transform 0.2s; }
.tb-enter-from, .tb-leave-to { opacity: 0; transform: translateY(10px); }
</style>
