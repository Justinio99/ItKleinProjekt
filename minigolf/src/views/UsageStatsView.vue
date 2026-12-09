<template>
  <div class="page">
    <header class="flex items-center gap-3">
      <router-link to="/konto" class="icon-btn" aria-label="Zurück zu Mein Konto"><AppIcon name="left" :size="22" /></router-link>
      <div>
        <p class="kicker">Admin</p>
        <h1 class="text-3xl font-bold">Nutzungsstatistik</h1>
      </div>
    </header>

    <div v-if="!isAdmin" class="glass mt-5 p-5 text-center text-white/60">Nur Admins sehen die Nutzungsstatistik.</div>

    <template v-else>
      <div class="seg-wrap mt-5" role="group" aria-label="Zeitraum">
        <button
          v-for="(r, key) in RANGES"
          :key="key"
          type="button"
          class="seg-btn"
          :class="{ on: range === key }"
          @click="setRange(key)"
        >{{ r.label }}</button>
      </div>

      <p v-if="loading" class="mt-10 text-center text-white/50">Lade Statistik…</p>
      <div v-else-if="error" class="glass mt-5 p-5 text-center">
        <p class="font-bold text-brand">{{ error }}</p>
        <button type="button" class="btn btn-ghost mt-3" @click="load">Nochmals versuchen</button>
      </div>

      <div v-else-if="agg.empty" class="glass mt-5 p-6 text-center" data-testid="usage-empty">
        <span class="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-sun/15 text-sun ring-1 ring-sun/25"><AppIcon name="chart" :size="26" /></span>
        <p class="mt-3 font-display text-lg font-bold">Noch keine Daten</p>
        <p class="mt-1 text-sm text-white/60">
          Sobald die App geöffnet wird, erscheinen hier anonyme Zähler. Das dauert pro Besuch bis zu einer Minute.
          Eigene Aufrufe mit <code class="rounded bg-white/10 px-1">?nostats</code> in der Adresse werden nicht mitgezählt.
        </p>
      </div>

      <template v-else>
        <!-- KPIs -->
        <section class="mt-4 grid grid-cols-2 gap-3" aria-label="Kennzahlen">
          <div class="glass !rounded-2xl p-4" data-testid="kpi-sessions">
            <p class="kicker">Sessions</p>
            <p class="mt-1 font-display text-3xl font-bold tabular-nums">{{ agg.sessions.total }}</p>
            <p class="text-xs text-white/50">Ø {{ perDay }} pro Tag</p>
          </div>
          <div class="glass !rounded-2xl p-4" data-testid="kpi-rounds">
            <p class="kicker">Runden</p>
            <p class="mt-1 font-display text-3xl font-bold tabular-nums">{{ agg.rounds.total }}</p>
            <p class="text-xs text-white/50">{{ agg.rounds.mitglied }} Mitglieder · {{ agg.rounds.gast }} Gäste</p>
          </div>
          <div class="glass !rounded-2xl p-4" data-testid="kpi-duration">
            <p class="kicker">Typische Dauer</p>
            <p class="mt-1 font-display text-2xl font-bold">{{ agg.medianBucket?.label || '–' }}</p>
            <p class="text-xs text-white/50">{{ Math.round(agg.longShare * 100) }} % länger als 1 Min.</p>
          </div>
          <div class="glass !rounded-2xl p-4" data-testid="kpi-members">
            <p class="kicker">Mitglieder-Anteil</p>
            <p class="mt-1 font-display text-3xl font-bold tabular-nums">{{ memberShare }} %</p>
            <p class="text-xs text-white/50">{{ agg.sessions.mitglied }} von {{ agg.sessions.total }} Sessions</p>
          </div>
        </section>

        <!-- Sessions chart -->
        <section class="glass mt-4 p-4" aria-labelledby="h-sessions">
          <h2 id="h-sessions" class="font-display text-lg font-bold">{{ range === '12m' ? 'Sessions pro Monat' : 'Sessions pro Tag' }}</h2>
          <p class="mb-2 text-xs text-white/50">Mitglied (eingeloggt) und Gast getrennt.</p>
          <StackedColumns :rows="chartRows" :label="range === '12m' ? 'Sessions pro Monat' : 'Sessions pro Tag'" />
        </section>

        <!-- Feature ranking -->
        <section class="glass mt-4 p-4" aria-labelledby="h-features">
          <h2 id="h-features" class="font-display text-lg font-bold">Beliebte Features</h2>
          <p class="mb-3 text-xs text-white/50">Wie viele Sessions das Feature genutzt haben (pro Session höchstens einmal).</p>
          <SplitBars v-if="featureRows.length" :rows="featureRows" />
          <p v-else class="text-sm text-white/50">Noch keine Feature-Nutzung im Zeitraum.</p>
        </section>

        <!-- Duration -->
        <section class="glass mt-4 p-4" aria-labelledby="h-duration">
          <h2 id="h-duration" class="font-display text-lg font-bold">Dauer der Sessions</h2>
          <p class="mb-3 text-xs text-white/50">Aktive Zeit in der App (ohne Hintergrund). Eine Session endet nach 30 Min. Pause.</p>
          <SplitBars :rows="agg.buckets" show-share />
        </section>

        <!-- Views -->
        <section class="glass mt-4 p-4" aria-labelledby="h-views">
          <h2 id="h-views" class="font-display text-lg font-bold">Meistbesuchte Seiten</h2>
          <p class="mb-3 text-xs text-white/50">Seitenaufrufe nach Seitenname, ohne Parameter oder Codes.</p>
          <SplitBars v-if="viewRows.length" :rows="viewRows" />
          <p v-else class="text-sm text-white/50">Noch keine Seitenaufrufe im Zeitraum.</p>
        </section>

        <section class="glass mt-4 p-4" aria-labelledby="h-onboarding" data-testid="usage-onboarding">
          <h2 id="h-onboarding" class="font-display text-lg font-bold">Einführung (Guide)</h2>
          <p class="mb-3 text-xs text-white/50">Wie oft die Einführung geöffnet, übersprungen oder bis zum Ende angesehen wurde.</p>
          <SplitBars :rows="onboardingRows" />
        </section>

        <section class="glass mt-4 p-4 text-sm">
          <h2 class="font-display text-lg font-bold">Installiert oder im Browser</h2>
          <p class="mt-1 text-white/70">
            <b class="text-white">{{ agg.pwa.standalone }}</b> Sessions als installierte App ·
            <b class="text-white">{{ agg.pwa.browser }}</b> im Browser
          </p>
        </section>
      </template>

      <p class="mt-5 px-1 text-center text-xs leading-relaxed text-white/40">
        Nur anonyme Zähler: keine Nutzer-IDs, keine Cookies, kein Personenbezug. Tage zählen nach UTC.
        Eigene Nutzung ausblenden: App mit <code class="rounded bg-white/10 px-1">?nostats</code> öffnen.
      </p>
    </template>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import AppIcon from '../components/AppIcon.vue'
import StackedColumns from '../components/usage/StackedColumns.vue'
import SplitBars from '../components/usage/SplitBars.vue'
import { useRole } from '../composables/useRole'
import { FEATURES } from '../lib/features'
import { RANGES, aggregateUsage } from '../lib/usageCore'
import { VIEW_LABELS, loadUsageDocs } from '../lib/usageAdmin'
import { shortLabel } from '../lib/usageChart'

const { isAdmin } = useRole()
const range = ref('7d')
const loading = ref(true)
const error = ref('')
const agg = ref(aggregateUsage({}, []))
let token = 0

const perDay = computed(() => {
  const v = agg.value.sessionsPerDay
  return v >= 10 ? Math.round(v) : (Math.round(v * 10) / 10).toString().replace('.', ',')
})
const memberShare = computed(() => {
  const s = agg.value.sessions
  return s.total ? Math.round((s.mitglied / s.total) * 100) : 0
})
const chartRows = computed(() => agg.value.series.map((r) => ({ ...r, short: shortLabel(r.key) })))
const ONBOARDING_LABELS = { open: 'Geöffnet', skip: 'Übersprungen', complete: 'Abgeschlossen', try: '«Ausprobieren» getippt' }
const onboardingRows = computed(() =>
  agg.value.onboarding.map((r) => ({ ...r, label: ONBOARDING_LABELS[r.key] || r.key })),
)
const featureRows = computed(() =>
  agg.value.featureRank.slice(0, 12).map((r) => ({ ...r, label: FEATURES[r.key]?.label || r.key })),
)
const viewRows = computed(() =>
  agg.value.viewRank.slice(0, 10).map((r) => ({ ...r, label: VIEW_LABELS[r.key] || r.key })),
)

async function load() {
  const mine = ++token
  loading.value = true
  error.value = ''
  try {
    const { docs, days } = await loadUsageDocs(range.value)
    if (mine !== token) return
    agg.value = aggregateUsage(docs, days, RANGES[range.value].group)
  } catch (e) {
    if (mine !== token) return
    error.value = 'Statistik konnte nicht geladen werden: ' + (e?.code === 'permission-denied' ? 'keine Berechtigung (Regeln noch nicht aktiv?)' : e?.message || 'unbekannter Fehler')
  } finally {
    if (mine === token) loading.value = false
  }
}

function setRange(key) {
  if (range.value === key) return
  range.value = key
  load()
}

onMounted(() => {
  if (isAdmin.value) load()
  else loading.value = false
})
</script>

<style scoped>
@reference "../style.css";
.seg-wrap {
  @apply flex gap-1 rounded-2xl bg-white/[0.07] ring-1 ring-white/10 p-1;
}
.seg-btn {
  @apply flex-1 rounded-xl px-1.5 py-2 text-[13px] font-bold text-white/55 transition disabled:opacity-40;
}
.seg-btn.on {
  @apply bg-sun text-ink shadow-md shadow-sun/20;
}
</style>
