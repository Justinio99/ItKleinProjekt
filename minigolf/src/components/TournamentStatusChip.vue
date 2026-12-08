<template>
  <span class="chip" :class="`chip-${status}`">
    <i v-if="status === 'offen'" class="pulse"></i>{{ STATUS_LABELS[status] || status }}
  </span>
</template>

<script setup>
import { STATUS_LABELS } from '../lib/tournaments'

defineProps({ status: { type: String, required: true } })
</script>

<style scoped>
@reference "../style.css";
.chip {
  @apply inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider ring-1;
}
.chip-offen { @apply bg-mint/15 text-mint ring-mint/35; }
.chip-geplant { @apply bg-sun/12 text-sun ring-sun/30; }
.chip-abgeschlossen { @apply bg-white/8 text-white/55 ring-white/15; }
.pulse {
  @apply h-1.5 w-1.5 rounded-full bg-mint;
  animation: pulse 1.6s ease-in-out infinite;
}
@keyframes pulse {
  0%, 100% { opacity: 1; transform: scale(1); }
  50% { opacity: 0.35; transform: scale(0.7); }
}
</style>
