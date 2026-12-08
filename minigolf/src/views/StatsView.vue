<template>
  <div class="space-y-5">
    <h1 class="text-3xl font-black text-center">Statistik</h1>

    <div class="flex justify-center gap-1.5 rounded-full bg-stone-200/70 p-1">
      <button
        v-for="opt in intervals"
        :key="opt.value"
        type="button"
        class="seg"
        :class="{ 'seg-on': interval === opt.value }"
        @click="interval = opt.value"
      >{{ opt.label }}</button>
    </div>

    <p v-if="loading" class="text-center text-stone-500">Lade Resultate…</p>
    <p v-else-if="error" class="text-center text-brand font-bold">{{ error }}</p>

    <template v-else>
      <section class="grid grid-cols-3 gap-2">
        <div class="stat"><span class="stat-v">{{ filtered.length }}</span><span class="stat-l">Spiele</span></div>
        <div class="stat"><span class="stat-v">{{ average ?? '–' }}</span><span class="stat-l">Ø Schläge</span></div>
        <div class="stat"><span class="stat-v">{{ best ?? '–' }}</span><span class="stat-l">Bestes</span></div>
      </section>

      <section class="card !p-3">
        <div v-if="filtered.length" class="h-64">
          <Line :data="chartData" :options="chartOptions" />
        </div>
        <p v-else class="text-center text-stone-500 py-10">
          Keine gespeicherten Spiele in diesem Zeitraum.
        </p>
      </section>

      <section v-if="filtered.length" class="card !p-3">
        <h2 class="font-extrabold mb-2 px-1">Gespeicherte Spiele</h2>
        <ul class="space-y-1.5">
          <li
            v-for="g in [...filtered].reverse()"
            :key="g.id"
            class="flex justify-between rounded-xl bg-stone-50 px-3 py-2"
          >
            <span class="text-stone-700">{{ formatDate(g.date) }}</span>
            <span class="font-black tabular-nums">{{ g.hits }} <span class="text-xs font-bold text-stone-500">Schläge</span></span>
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
import { collection, getDocs } from 'firebase/firestore'
import { db } from '../lib/firebase'
import { useAuthStore } from '../stores/auth'

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Filler, Tooltip, Legend)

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
  await auth.ready()
  const uid = auth.user?.uid
  if (!uid) return
  try {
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
    // Average per calendar month over the last 12 months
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
        borderColor: '#d7261e',
        backgroundColor: 'rgba(215, 38, 30, 0.12)',
        pointBackgroundColor: '#fff',
        pointBorderColor: '#d7261e',
        pointBorderWidth: 2,
        pointRadius: 4,
        borderWidth: 3,
        tension: 0.3,
        fill: true,
        spanGaps: true,
      },
    ],
  }
})

const chartOptions = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: { legend: { display: true, position: 'bottom' } },
  scales: {
    y: { beginAtZero: false, ticks: { precision: 0 } },
    x: { grid: { display: false } },
  },
}
</script>

<style scoped>
@reference "../style.css";
.seg { @apply flex-1 rounded-full px-3 py-2 text-sm font-bold text-stone-600 transition; }
.seg-on { @apply bg-white text-ink shadow; }
.stat { @apply card !p-3 text-center flex flex-col; }
.stat-v { @apply text-2xl font-black tabular-nums; }
.stat-l { @apply text-xs font-bold text-stone-500; }
</style>
