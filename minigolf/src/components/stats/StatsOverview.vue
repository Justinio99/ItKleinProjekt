<template>
  <div>
    <div class="seg-wrap" role="tablist" aria-label="Zeitraum">
      <button
        v-for="opt in intervals"
        :key="opt.value"
        type="button"
        role="tab"
        class="seg-btn"
        :class="{ on: interval === opt.value }"
        :aria-selected="interval === opt.value"
        @click="interval = opt.value"
      >{{ opt.label }}</button>
    </div>

    <section class="mt-4 grid grid-cols-2 gap-2.5">
      <div class="glass stat">
        <span class="v">{{ s.rounds }}</span>
        <span class="l">Runden</span>
      </div>
      <div class="glass stat">
        <span class="v text-sun">{{ s.avg ?? '–' }}</span>
        <span class="l">Ø Schläge</span>
      </div>
      <div class="glass stat">
        <span class="v text-mint">{{ s.best ?? '–' }}</span>
        <span class="l">Beste Runde</span>
      </div>
      <div class="glass stat">
        <span class="v text-[#4dabff]">{{ s.aces }}</span>
        <span class="l">Asse · {{ s.aceRate }}%</span>
      </div>
    </section>

    <section class="glass mt-4 p-4">
      <div class="flex items-baseline justify-between mb-2">
        <h2 class="font-display text-lg font-bold">Verlauf</h2>
        <span v-if="trendDelta != null" class="text-xs font-bold" :class="trendDelta <= 0 ? 'text-mint' : 'text-[#ff8b84]'">
          {{ trendDelta <= 0 ? '▼' : '▲' }} {{ Math.abs(trendDelta) }} vs. Anfang
        </span>
      </div>
      <div v-if="complete.length" class="h-60">
        <Line :data="trendData" :options="trendOptions" />
      </div>
      <div v-else class="py-10 text-center text-white/50">
        <AppIcon name="chart" :size="36" class="mx-auto mb-2 opacity-60" />
        Keine kompletten Runden in diesem Zeitraum.
      </div>
    </section>

    <section v-if="s.holesPlayed" class="glass mt-4 p-4">
      <h2 class="font-display text-lg font-bold">Schlag-Verteilung</h2>
      <p class="text-xs text-white/45 mb-2">Wie oft du pro Bahn 1–7 Schläge gebraucht hast</p>
      <div class="h-44">
        <Bar :data="distData" :options="distOptions" />
      </div>
    </section>

    <section v-if="filtered.length" class="glass mt-4 p-4">
      <h2 class="font-display text-lg font-bold mb-3">Gespeicherte Runden</h2>
      <ul class="space-y-2">
        <li
          v-for="g in recent"
          :key="g.id"
          class="flex items-center justify-between rounded-2xl bg-white/5 px-4 py-3"
        >
          <span class="text-white/70">
            {{ fmtFull.format(g.date) }}
            <span v-if="!g.complete" class="ml-1 text-[11px] text-white/40">(unvollständig)</span>
          </span>
          <span class="font-display text-xl font-bold tabular-nums" :class="{ 'text-mint': g.total === allBest && g.complete }">
            {{ g.total }} <span class="text-xs font-medium text-white/45">Schläge</span>
          </span>
        </li>
      </ul>
      <button
        v-if="filtered.length > 8"
        type="button"
        class="btn btn-ghost w-full mt-3 !py-2.5 text-sm"
        @click="showAll = !showAll"
      >{{ showAll ? 'Weniger anzeigen' : `Alle ${filtered.length} anzeigen` }}</button>
    </section>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { Line, Bar } from 'vue-chartjs'
import AppIcon from '../AppIcon.vue'
import { tooltip, tick, gridLine } from './chartSetup'
import { computeStats } from '../../lib/stats'
import { track } from '../../lib/analytics'

const props = defineProps({ games: { type: Array, required: true } })

const intervals = [
  { value: 'month', label: 'Monat' },
  { value: 'quarter', label: '3 Monate' },
  { value: 'year', label: 'Jahr' },
  { value: 'all', label: 'Alle' },
]
const interval = ref('all')
const showAll = ref(false)
watch(interval, (v) => track('stats_view', { range: v }))

const rangeStart = computed(() => {
  const d = new Date()
  if (interval.value === 'month') d.setMonth(d.getMonth() - 1)
  else if (interval.value === 'quarter') d.setMonth(d.getMonth() - 3)
  else if (interval.value === 'year') d.setFullYear(d.getFullYear() - 1)
  else return null
  return d
})
const filtered = computed(() =>
  rangeStart.value ? props.games.filter((g) => g.date >= rangeStart.value) : props.games,
)
const complete = computed(() => filtered.value.filter((g) => g.complete))
const s = computed(() => computeStats(filtered.value))
const allBest = computed(() => computeStats(props.games).best)
const recent = computed(() => {
  const r = [...filtered.value].reverse()
  return showAll.value ? r : r.slice(0, 8)
})

const fmtDay = new Intl.DateTimeFormat('de-CH', { day: '2-digit', month: '2-digit' })
const fmtFull = new Intl.DateTimeFormat('de-CH', { day: '2-digit', month: '2-digit', year: 'numeric' })

// Rolling average over the last 5 rounds, to make the trend visible.
const rolling = computed(() =>
  complete.value.map((_, i, arr) => {
    const w = arr.slice(Math.max(0, i - 4), i + 1)
    return Math.round((w.reduce((a, g) => a + g.total, 0) / w.length) * 10) / 10
  }),
)
const trendDelta = computed(() => {
  const r = rolling.value
  if (r.length < 3) return null
  return Math.round((r[r.length - 1] - r[0]) * 10) / 10
})

const trendData = computed(() => ({
  labels: complete.value.map((g) => fmtDay.format(g.date)),
  datasets: [
    {
      label: 'Schläge',
      data: complete.value.map((g) => g.total),
      borderColor: 'rgba(255,210,63,0.55)',
      backgroundColor: (ctx) => {
        const area = ctx.chart.chartArea
        if (!area) return 'rgba(255, 210, 63, 0.12)'
        const g = ctx.chart.ctx.createLinearGradient(0, area.top, 0, area.bottom)
        g.addColorStop(0, 'rgba(255, 210, 63, 0.30)')
        g.addColorStop(1, 'rgba(255, 210, 63, 0)')
        return g
      },
      pointBackgroundColor: '#0b1c12',
      pointBorderColor: '#ffd23f',
      pointBorderWidth: 2,
      pointRadius: 3.5,
      borderWidth: 2,
      tension: 0.3,
      fill: true,
    },
    {
      label: 'Ø letzte 5',
      data: rolling.value,
      borderColor: '#3ddc97',
      borderWidth: 2.5,
      borderDash: [6, 4],
      pointRadius: 0,
      tension: 0.4,
      fill: false,
    },
  ],
}))

const trendOptions = {
  responsive: true,
  maintainAspectRatio: false,
  interaction: { mode: 'index', intersect: false },
  plugins: {
    legend: { display: true, labels: { color: 'rgba(255,255,255,0.6)', boxWidth: 14, boxHeight: 2 } },
    tooltip,
  },
  scales: {
    y: { ticks: { ...tick, precision: 0 }, grid: gridLine, border: { display: false } },
    x: { ticks: { ...tick, maxRotation: 0, autoSkipPadding: 12 }, grid: { display: false }, border: { display: false } },
  },
}

const DIST_COLORS = ['#3ddc97', '#7fe0a8', '#ffd23f', '#ffb347', '#ff8b5a', '#ff6a5c', '#e5322b']
const distData = computed(() => ({
  labels: ['1', '2', '3', '4', '5', '6', '7'],
  datasets: [
    {
      label: 'Bahnen',
      data: s.value.distribution,
      backgroundColor: DIST_COLORS,
      borderRadius: 8,
      maxBarThickness: 34,
    },
  ],
}))
const distOptions = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: { display: false },
    tooltip: { ...tooltip, callbacks: { title: (i) => `${i[0].label} Schlag/Schläge` } },
  },
  scales: {
    y: { ticks: { ...tick, precision: 0 }, grid: gridLine, border: { display: false } },
    x: { ticks: tick, grid: { display: false }, border: { display: false } },
  },
}
</script>

<style scoped>
@reference "../../style.css";
.seg-wrap { @apply flex gap-1 rounded-2xl bg-white/[0.07] ring-1 ring-white/10 p-1; }
.seg-btn { @apply flex-1 rounded-xl px-2 py-2.5 text-sm font-bold text-white/55 transition; }
.seg-btn.on { @apply bg-sun text-ink shadow-md shadow-sun/20; }
.stat { @apply !rounded-2xl p-3.5 text-center flex flex-col gap-0.5; }
.stat .v { @apply font-display text-3xl font-bold tabular-nums leading-tight; }
.stat .l { @apply text-[11px] font-bold uppercase tracking-wider text-white/45; }
</style>
