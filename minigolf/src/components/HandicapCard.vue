<template>
  <section class="glass hcp-card p-4">
    <div class="flex items-start justify-between gap-3">
      <div class="min-w-0">
        <p class="kicker flex items-center gap-2">
          Handicap
          <span v-if="handicap.value != null && handicap.provisional" class="badge">provisorisch</span>
        </p>
        <p v-if="loading" class="mt-2 text-white/50">Wird berechnet…</p>
        <template v-else-if="handicap.value != null">
          <p class="mt-1 flex items-baseline gap-2">
            <span class="font-display text-5xl font-bold tabular-nums text-sun leading-none">
              {{ formatHandicap(handicap.value) }}
            </span>
            <span v-if="trend" class="trend" :class="trend.cls">{{ trend.text }}</span>
          </p>
          <p class="mt-2 text-sm text-white/60">
            Beste {{ handicap.bestCount }} von {{ handicap.roundsInWindow }}
            {{ handicap.roundsInWindow === 1 ? 'Runde' : 'Runden' }}: Ø {{ formatAvg(handicap.bestAverage) }}
            − Referenz {{ handicap.referenceScore }}
          </p>
        </template>
        <template v-else>
          <p class="font-display text-3xl font-bold mt-1 text-white/40">–</p>
          <p class="mt-2 text-sm text-white/60">
            Noch keine vollständige 18-Bahnen-Runde gespeichert. Speichere eine Runde, um dein Handicap zu erhalten.
          </p>
        </template>
      </div>
      <button
        type="button"
        class="icon-btn shrink-0 !text-sun"
        aria-label="So wird dein Handicap berechnet"
        @click="openInfo"
      >
        <AppIcon name="info" :size="20" />
      </button>
    </div>

    <p v-if="handicap.value != null && handicap.provisional" class="mt-3 text-xs text-white/55 bg-white/5 rounded-xl px-3 py-2">
      Provisorisch: Für ein definitives Handicap braucht es mindestens {{ config.minRounds }} gewertete Runden
      ({{ handicap.countedRounds }} von {{ config.minRounds }}).
    </p>
    <p v-if="error" class="mt-3 text-xs text-brand">{{ error }}</p>

    <!-- History -->
    <div v-if="history.length >= 2" class="mt-4">
      <p class="kicker !tracking-widest mb-2">Verlauf</p>
      <div class="h-40">
        <Line :data="chartData" :options="chartOptions" />
      </div>
    </div>

    <button type="button" class="link mt-3" @click="openInfo">So wird dein Handicap berechnet</button>

    <HandicapInfoSheet
      :open="infoOpen"
      :example="handicap.value != null ? handicap : null"
      :config="config"
      @close="infoOpen = false"
    />
  </section>
</template>

<script setup>
import { computed, ref } from 'vue'
import { Line } from 'vue-chartjs'
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Filler,
  Tooltip,
} from 'chart.js'
import AppIcon from './AppIcon.vue'
import HandicapInfoSheet from './HandicapInfoSheet.vue'
import { useHandicap } from '../composables/useHandicap'
import { formatHandicap } from '../lib/handicap'
import { track } from '../lib/analytics'

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Filler, Tooltip)

const { config, loading, error, handicap, history } = useHandicap()
const infoOpen = ref(false)

function openInfo() {
  infoOpen.value = true
  track('handicap_info_open')
}

function formatAvg(v) {
  return typeof v === 'number' ? v.toFixed(1) : '–'
}

const trend = computed(() => {
  const h = history.value
  if (h.length < 2) return null
  const diff = Math.round((h[h.length - 1].handicap - h[h.length - 2].handicap) * 10) / 10
  if (diff === 0) return { text: '±0', cls: 'flat' }
  // Lower handicap = improvement.
  return diff < 0
    ? { text: `▼ ${Math.abs(diff).toFixed(1)}`, cls: 'good' }
    : { text: `▲ ${diff.toFixed(1)}`, cls: 'bad' }
})

const fmtDay = new Intl.DateTimeFormat('de-CH', { day: '2-digit', month: '2-digit' })
const fmtFull = new Intl.DateTimeFormat('de-CH', { day: '2-digit', month: '2-digit', year: 'numeric' })

const chartData = computed(() => ({
  labels: history.value.map((p, i) => (p.date ? fmtDay.format(p.date) : `Runde ${i + 1}`)),
  datasets: [
    {
      label: 'Handicap',
      data: history.value.map((p) => p.handicap),
      borderColor: '#3ddc97',
      backgroundColor: (ctx) => {
        const area = ctx.chart.chartArea
        if (!area) return 'rgba(61, 220, 151, 0.12)'
        const g = ctx.chart.ctx.createLinearGradient(0, area.top, 0, area.bottom)
        g.addColorStop(0, 'rgba(61, 220, 151, 0.32)')
        g.addColorStop(1, 'rgba(61, 220, 151, 0)')
        return g
      },
      pointBackgroundColor: history.value.map((p) => (p.provisional ? '#0b1c12' : '#3ddc97')),
      pointBorderColor: '#3ddc97',
      pointBorderWidth: 2,
      pointRadius: 3.5,
      borderWidth: 2.5,
      tension: 0.3,
      fill: true,
    },
  ],
}))

const chartOptions = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: { display: false },
    tooltip: {
      backgroundColor: 'rgba(5, 11, 7, 0.95)',
      borderColor: 'rgba(255,255,255,0.15)',
      borderWidth: 1,
      titleColor: '#fff',
      bodyColor: '#3ddc97',
      padding: 10,
      cornerRadius: 12,
      callbacks: {
        title: (items) => {
          const p = history.value[items[0].dataIndex]
          return p?.date ? fmtFull.format(p.date) : items[0].label
        },
        label: (item) => {
          const p = history.value[item.dataIndex]
          return `Handicap ${formatHandicap(p.handicap)}${p.provisional ? ' (provisorisch)' : ''} · Runde ${p.score}`
        },
      },
    },
  },
  scales: {
    y: {
      ticks: { color: 'rgba(255,255,255,0.55)' },
      grid: { color: 'rgba(255,255,255,0.08)' },
      border: { display: false },
    },
    x: {
      ticks: { color: 'rgba(255,255,255,0.55)', maxRotation: 0, autoSkip: true, maxTicksLimit: 6 },
      grid: { display: false },
      border: { display: false },
    },
  },
}
</script>

<style scoped>
@reference "../style.css";
.hcp-card {
  background-image: linear-gradient(135deg, rgba(255, 210, 63, 0.08), transparent 55%);
}
.badge {
  @apply rounded-full bg-white/10 ring-1 ring-white/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white/70;
}
.trend {
  @apply rounded-full px-2 py-0.5 text-xs font-bold tabular-nums;
}
.trend.good { @apply bg-mint/15 text-mint; }
.trend.bad { @apply bg-brand/15 text-[#ff8b84]; }
.trend.flat { @apply bg-white/10 text-white/60; }
.link {
  @apply text-sm font-bold text-sun underline underline-offset-4;
}
</style>
