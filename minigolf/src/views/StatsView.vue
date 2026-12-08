<template>
  <div class="page">
    <header>
      <p class="kicker">Meine Resultate</p>
      <h1 class="text-4xl font-bold">Statistik</h1>
    </header>

    <!-- Handicap (all saved rounds, independent of the selected period) -->
    <HandicapCard class="mt-5" />

    <div class="seg-wrap mt-5" role="tablist">
      <button
        v-for="opt in intervals"
        :key="opt.value"
        type="button"
        role="tab"
        class="seg-btn"
        :class="{ on: interval === opt.value }"
        :aria-selected="interval === opt.value"
        @click="selectInterval(opt.value)"
      >{{ opt.label }}</button>
    </div>

    <p v-if="loading" class="mt-10 text-center text-white/50">Lade Resultate…</p>
    <p v-else-if="error" class="mt-10 text-center text-brand font-bold">{{ error }}</p>

    <template v-else>
      <section class="mt-4 grid grid-cols-3 gap-2.5">
        <div class="glass stat">
          <span class="v">{{ filtered.length }}</span>
          <span class="l">Spiele</span>
        </div>
        <div class="glass stat">
          <span class="v text-sun">{{ average ?? '–' }}</span>
          <span class="l">Ø Schläge</span>
        </div>
        <div class="glass stat">
          <span class="v text-mint">{{ best ?? '–' }}</span>
          <span class="l">Bestes</span>
        </div>
      </section>

      <section class="glass mt-4 p-4">
        <div v-if="filtered.length" class="h-64">
          <Line :data="chartData" :options="chartOptions" />
        </div>
        <div v-else class="py-10 text-center text-white/50">
          <AppIcon name="chart" :size="36" class="mx-auto mb-2 opacity-60" />
          Keine gespeicherten Spiele in diesem Zeitraum.
        </div>
      </section>

      <section v-if="filtered.length" class="glass mt-4 p-4">
        <h2 class="font-display text-lg font-bold mb-3">Gespeicherte Spiele</h2>
        <ul class="space-y-2">
          <li
            v-for="g in [...filtered].reverse()"
            :key="g.id"
            class="flex items-center justify-between rounded-2xl bg-white/5 px-4 py-3"
          >
            <span class="text-white/70">{{ formatDate(g.date) }}</span>
            <span class="font-display text-xl font-bold tabular-nums">
              {{ g.hits }} <span class="text-xs font-medium text-white/45">Schläge</span>
            </span>
          </li>
        </ul>
      </section>
    </template>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { Line } from 'vue-chartjs'
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Filler,
  Tooltip,
  Legend,
} from 'chart.js'
import AppIcon from '../components/AppIcon.vue'
import HandicapCard from '../components/HandicapCard.vue'
import { useAuthStore } from '../stores/auth'
import { track } from '../lib/analytics'

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Filler, Tooltip, Legend)
ChartJS.defaults.font.family = "'Inter Variable', system-ui, sans-serif"

const auth = useAuthStore()

const intervals = [
  { value: 'oneMonth', label: 'Letzter Monat' },
  { value: 'threeMonths', label: '3 Monate' },
  { value: 'year', label: 'Jahr' },
]
const interval = ref('year')
const loading = ref(true)
const error = ref('')
const games = ref([]) // { id, date: Date, hits: number }

function toDate(v) {
  if (!v) return null
  if (typeof v.toDate === 'function') return v.toDate()
  if (v instanceof Date) return v
  if (typeof v === 'number') return new Date(v)
  if (typeof v === 'string') return new Date(v)
  if (typeof v.seconds === 'number') return new Date(v.seconds * 1000)
  return null
}

onMounted(async () => {
  track('stats_view', { range: interval.value })
  await auth.ready()
  const uid = auth.user?.uid
  if (!uid) return
  try {
    const [{ db }, { collection, getDocs }] = await Promise.all([
      import('../lib/firebaseDb'),
      import('firebase/firestore'),
    ])
    const snap = await getDocs(collection(db, 'playedGames', uid, uid))
    games.value = snap.docs
      .map((d) => {
        const data = d.data()
        return { id: d.id, date: toDate(data.createdAt), hits: Number(data.caclHits) || 0 }
      })
      .filter((g) => g.date && !Number.isNaN(g.date.getTime()))
      .sort((a, b) => a.date - b.date)
  } catch (err) {
    error.value = 'Resultate konnten nicht geladen werden: ' + (err?.message || '')
  } finally {
    loading.value = false
  }
})

function selectInterval(value) {
  interval.value = value
  track('stats_view', { range: value })
}

const rangeStart = computed(() => {
  const d = new Date()
  if (interval.value === 'oneMonth') d.setMonth(d.getMonth() - 1)
  else if (interval.value === 'threeMonths') d.setMonth(d.getMonth() - 3)
  else d.setFullYear(d.getFullYear() - 1)
  return d
})

const filtered = computed(() => games.value.filter((g) => g.date >= rangeStart.value))

const average = computed(() => {
  if (!filtered.value.length) return null
  const s = filtered.value.reduce((a, g) => a + g.hits, 0)
  return (s / filtered.value.length).toFixed(1)
})
const best = computed(() =>
  filtered.value.length ? Math.min(...filtered.value.map((g) => g.hits)) : null,
)

const fmtDay = new Intl.DateTimeFormat('de-CH', { day: '2-digit', month: '2-digit' })
const fmtMonth = new Intl.DateTimeFormat('de-CH', { month: 'short' })
const fmtFull = new Intl.DateTimeFormat('de-CH', { day: '2-digit', month: '2-digit', year: 'numeric' })

function formatDate(d) {
  return fmtFull.format(d)
}

const chartData = computed(() => {
  let labels
  let values
  if (interval.value === 'year') {
    const months = []
    const now = new Date()
    for (let i = 11; i >= 0; i--) {
      const m = new Date(now.getFullYear(), now.getMonth() - i, 1)
      months.push({ key: `${m.getFullYear()}-${m.getMonth()}`, label: fmtMonth.format(m), sum: 0, n: 0 })
    }
    filtered.value.forEach((g) => {
      const key = `${g.date.getFullYear()}-${g.date.getMonth()}`
      const m = months.find((x) => x.key === key)
      if (m) {
        m.sum += g.hits
        m.n++
      }
    })
    labels = months.map((m) => m.label)
    values = months.map((m) => (m.n ? Math.round((m.sum / m.n) * 10) / 10 : null))
  } else {
    labels = filtered.value.map((g) => fmtDay.format(g.date))
    values = filtered.value.map((g) => g.hits)
  }
  return {
    labels,
    datasets: [
      {
        label: interval.value === 'year' ? 'Ø Schläge pro Monat' : 'Schläge',
        data: values,
        borderColor: '#ffd23f',
        backgroundColor: (ctx) => {
          const { chart } = ctx
          const area = chart.chartArea
          if (!area) return 'rgba(255, 210, 63, 0.15)'
          const g = chart.ctx.createLinearGradient(0, area.top, 0, area.bottom)
          g.addColorStop(0, 'rgba(255, 210, 63, 0.38)')
          g.addColorStop(1, 'rgba(255, 210, 63, 0)')
          return g
        },
        pointBackgroundColor: '#0b1c12',
        pointBorderColor: '#ffd23f',
        pointBorderWidth: 2.5,
        pointRadius: 4,
        pointHoverRadius: 6,
        borderWidth: 3,
        tension: 0.35,
        fill: true,
        spanGaps: true,
      },
    ],
  }
})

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
      bodyColor: '#ffd23f',
      padding: 10,
      cornerRadius: 12,
    },
  },
  scales: {
    y: {
      beginAtZero: false,
      ticks: { precision: 0, color: 'rgba(255,255,255,0.55)' },
      grid: { color: 'rgba(255,255,255,0.08)' },
      border: { display: false },
    },
    x: {
      ticks: { color: 'rgba(255,255,255,0.55)', maxRotation: 0 },
      grid: { display: false },
      border: { display: false },
    },
  },
}
</script>

<style scoped>
@reference "../style.css";
.seg-wrap {
  @apply flex gap-1 rounded-2xl bg-white/[0.07] ring-1 ring-white/10 p-1;
}
.seg-btn {
  @apply flex-1 rounded-xl px-2 py-2.5 text-sm font-bold text-white/55 transition;
}
.seg-btn.on {
  @apply bg-sun text-ink shadow-md shadow-sun/20;
}
.stat {
  @apply !rounded-2xl p-3.5 text-center flex flex-col gap-0.5;
}
.stat .v {
  @apply font-display text-3xl font-bold tabular-nums leading-tight;
}
.stat .l {
  @apply text-[11px] font-bold uppercase tracking-wider text-white/45;
}
</style>
