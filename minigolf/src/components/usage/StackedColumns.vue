<template>
  <figure class="w-full">
    <svg :viewBox="`0 0 ${W} ${H}`" class="block w-full" role="img" :aria-label="label">
      <!-- grid + y labels -->
      <g v-for="t in ticks" :key="t" class="text-white/35">
        <line :x1="PL" :x2="W" :y1="y(t)" :y2="y(t)" stroke="currentColor" stroke-width="0.5" stroke-dasharray="2 3" />
        <text :x="PL - 4" :y="y(t) + 3" text-anchor="end" font-size="9" fill="currentColor">{{ t }}</text>
      </g>
      <g v-for="(r, i) in rows" :key="r.key">
        <rect :x="x(i)" :y="y(r.mitglied + r.gast)" :width="bw" :height="Math.max(0, y(r.gast) - y(r.mitglied + r.gast))" rx="1.5" class="fill-sun" />
        <rect :x="x(i)" :y="y(r.gast)" :width="bw" :height="Math.max(0, y(0) - y(r.gast))" rx="1.5" class="fill-sky" />
      </g>
      <text v-for="i in labelIdx" :key="'l' + i" :x="x(i) + bw / 2" :y="H - 4" text-anchor="middle" font-size="9" class="fill-white/45">
        {{ rows[i].short }}
      </text>
    </svg>
    <figcaption class="mt-2 flex items-center justify-center gap-4 text-xs text-white/60">
      <span class="inline-flex items-center gap-1.5"><i class="h-2.5 w-2.5 rounded-sm bg-sun"></i>Mitglied</span>
      <span class="inline-flex items-center gap-1.5"><i class="h-2.5 w-2.5 rounded-sm bg-sky"></i>Gast</span>
    </figcaption>
  </figure>
</template>

<script setup>
import { computed } from 'vue'
import { niceMax } from '../../lib/usageChart'

const props = defineProps({
  rows: { type: Array, required: true }, // [{ key, short, mitglied, gast }]
  label: { type: String, default: 'Sessions' },
})
const W = 320
const H = 150
const PL = 24
const PT = 8
const PB = 18
const max = computed(() => niceMax(Math.max(0, ...props.rows.map((r) => r.mitglied + r.gast))))
const n = computed(() => Math.max(1, props.rows.length))
const slot = computed(() => (W - PL) / n.value)
const bw = computed(() => Math.max(2, slot.value * 0.68))
const x = (i) => PL + i * slot.value + (slot.value - bw.value) / 2
const y = (v) => H - PB - (v / max.value) * (H - PB - PT)
const ticks = computed(() => [0, Math.round(max.value / 2), max.value].filter((v, i, a) => a.indexOf(v) === i))
const labelIdx = computed(() => {
  const len = props.rows.length
  const step = len <= 7 ? 1 : len <= 12 ? 2 : Math.ceil(len / 6)
  const out = []
  for (let i = 0; i < len; i += step) out.push(i)
  return out
})
</script>

<style scoped>
.fill-sun { fill: var(--color-sun); }
.fill-sky { fill: #5eb6ff; }
.bg-sky { background-color: #5eb6ff; }
</style>
