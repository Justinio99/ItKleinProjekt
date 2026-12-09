<template>
  <ul class="space-y-2.5">
    <li v-for="r in rows" :key="r.key">
      <div class="flex items-baseline justify-between gap-3 text-sm">
        <span class="min-w-0 truncate font-semibold text-white/90">{{ r.label }}</span>
        <span class="shrink-0 tabular-nums text-white/60">
          {{ r.total }}<span v-if="showShare && grand" class="text-white/35"> · {{ pct(r.total, grand) }}</span>
        </span>
      </div>
      <div class="mt-1 flex h-2.5 overflow-hidden rounded-full bg-white/[0.07]" role="img" :aria-label="`${r.label}: ${r.mitglied} Mitglied, ${r.gast} Gast`">
        <span class="h-full bg-sun" :style="{ width: w(r.mitglied) }"></span>
        <span class="h-full" style="background: #5eb6ff" :style="{ width: w(r.gast) }"></span>
      </div>
    </li>
  </ul>
</template>

<script setup>
import { computed } from 'vue'
const props = defineProps({
  rows: { type: Array, required: true }, // [{ key, label, mitglied, gast, total }]
  showShare: { type: Boolean, default: false },
})
const max = computed(() => Math.max(1, ...props.rows.map((r) => r.total)))
const grand = computed(() => props.rows.reduce((a, r) => a + r.total, 0))
const w = (v) => `${(v / max.value) * 100}%`
const pct = (v, t) => `${Math.round((v / t) * 100)} %`
</script>
