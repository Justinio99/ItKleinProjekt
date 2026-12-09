<template>
  <div class="spark" role="img" :aria-label="aria">
    <div v-for="(p, i) in points" :key="p.sessionId || i" class="col">
      <span class="val">{{ fmt(p.average) }}</span>
      <span class="bar-wrap"><span class="bar" :class="{ last: i === points.length - 1 }" :style="{ height: height(p.average) }"></span></span>
      <span class="day">{{ day(p.date) }}</span>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { avg as fmt } from '../../lib/practice'

const props = defineProps({
  points: { type: Array, default: () => [] }, // [{ sessionId, date, average }]
})
const max = computed(() => Math.max(1, ...props.points.map((p) => p.average || 0)))
const height = (v) => `${Math.max(8, Math.round(((v || 0) / max.value) * 100))}%`
const dFmt = new Intl.DateTimeFormat('de-CH', { day: '2-digit', month: '2-digit' })
const day = (t) => (t ? dFmt.format(new Date(t)) : '')
const aria = computed(() => `Durchschnitt pro Training: ${props.points.map((p) => fmt(p.average)).join(', ')}`)
</script>

<style scoped>
.spark { display: flex; align-items: flex-end; gap: 6px; height: 92px; }
.col { flex: 1; min-width: 0; display: flex; flex-direction: column; align-items: center; height: 100%; gap: 3px; }
.val { font-size: 0.68rem; font-weight: 700; color: rgba(255, 255, 255, 0.7); font-variant-numeric: tabular-nums; }
.bar-wrap { flex: 1; width: 100%; display: flex; align-items: flex-end; justify-content: center; }
.bar { width: 70%; max-width: 28px; border-radius: 6px 6px 3px 3px; background: rgba(255, 255, 255, 0.22); }
.bar.last { background: #ffd23f; }
.day { font-size: 0.62rem; color: rgba(255, 255, 255, 0.45); white-space: nowrap; }
</style>
