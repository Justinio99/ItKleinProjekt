<template>
  <div>
    <section class="glass p-4">
      <div class="flex items-baseline justify-between">
        <h2 class="font-display text-lg font-bold">Abzeichen</h2>
        <span class="text-sm font-bold text-sun">{{ unlocked }} / {{ badges.length }}</span>
      </div>
      <div class="mt-1 h-1.5 rounded-full bg-white/10 overflow-hidden">
        <div class="h-full rounded-full bg-sun" :style="{ width: `${(unlocked / badges.length) * 100}%` }"></div>
      </div>
      <ul class="mt-4 grid grid-cols-3 gap-2.5">
        <li
          v-for="b in badges"
          :key="b.id"
          class="badge"
          :class="{ locked: !b.unlocked, fresh: highlight.includes(b.id) }"
        >
          <span class="ico" aria-hidden="true">{{ b.icon }}</span>
          <span class="t">{{ b.title }}</span>
          <span class="d">{{ b.desc }}</span>
          <span v-if="!b.unlocked && b.progress" class="prog">
            <i :style="{ width: `${(b.progress[0] / b.progress[1]) * 100}%` }"></i>
          </span>
          <span v-if="!b.unlocked" class="lock"><AppIcon name="lock" :size="12" /></span>
          <span class="sr-only">{{ b.unlocked ? 'freigeschaltet' : 'gesperrt' }}</span>
        </li>
      </ul>
    </section>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import AppIcon from '../AppIcon.vue'

const props = defineProps({
  badges: { type: Array, required: true },
  highlight: { type: Array, default: () => [] },
})
const unlocked = computed(() => props.badges.filter((b) => b.unlocked).length)
</script>

<style scoped>
@reference "../../style.css";
.badge {
  @apply relative flex flex-col items-center text-center rounded-2xl bg-gradient-to-b from-sun/15 to-white/[0.04]
    ring-1 ring-sun/30 px-2 pt-3 pb-2.5;
}
.badge .ico { @apply text-3xl leading-none drop-shadow; }
.badge .t { @apply mt-1.5 font-display text-[13px] font-bold leading-tight; }
.badge .d { @apply mt-0.5 text-[10px] leading-snug text-white/50; }
.badge.locked { @apply from-white/[0.04] to-white/[0.02] ring-white/10; }
.badge.locked .ico { filter: grayscale(1); opacity: 0.35; }
.badge.locked .t { @apply text-white/55; }
.lock { @apply absolute top-1.5 right-1.5 text-white/35; }
.prog { @apply mt-1.5 h-1 w-full rounded-full bg-white/10 overflow-hidden; }
.prog i { @apply block h-full bg-white/40 rounded-full; }
.badge.fresh { animation: glow 1.6s ease-in-out 3; }
@keyframes glow {
  50% { box-shadow: 0 0 0 3px rgba(255, 210, 63, 0.6), 0 0 24px rgba(255, 210, 63, 0.45); }
}
</style>
