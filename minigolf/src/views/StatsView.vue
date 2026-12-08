<template>
  <div class="page">
    <header class="flex items-end justify-between gap-3">
      <div>
        <p class="kicker">Meine Resultate</p>
        <h1 class="text-4xl font-bold">Statistik</h1>
      </div>
      <button
        v-if="statsStore.loaded"
        type="button"
        class="icon-btn"
        aria-label="Neu laden"
        @click="reloadAll"
      ><AppIcon name="replay" :size="18" /></button>
    </header>

    <OfflineNote v-if="!online" class="mt-4">Offline – du siehst den zuletzt geladenen Stand. Neu gespeicherte Runden erscheinen nach der Synchronisierung.</OfflineNote>

    <!-- Handicap (all saved rounds, independent of the selected period) -->
    <HandicapCard class="mt-5" />

    <nav class="tabs mt-5" role="tablist" aria-label="Statistik-Bereiche">
      <button
        v-for="t in tabs"
        :key="t.value"
        type="button"
        role="tab"
        class="tab"
        :class="{ on: tab === t.value }"
        :aria-selected="tab === t.value"
        @click="selectTab(t.value)"
      >
        <AppIcon :name="t.icon" :size="18" />
        <span>{{ t.label }}</span>
      </button>
    </nav>

    <div v-if="statsStore.loading && !statsStore.loaded" class="mt-6 space-y-3" aria-busy="true">
      <div class="skeleton h-24"></div>
      <div class="skeleton h-60"></div>
      <p class="text-center text-sm text-white/45">Lade Resultate…</p>
    </div>
    <p v-else-if="statsStore.error" class="mt-10 text-center text-brand font-bold">{{ statsStore.error }}</p>

    <template v-else-if="statsStore.loaded">
      <section v-if="!statsStore.games.length && tab !== 'club'" class="glass mt-4 p-6 text-center">
        <AppIcon name="chart" :size="40" class="mx-auto mb-2 text-sun" />
        <p class="font-display text-xl font-bold">Noch keine Runden gespeichert</p>
        <p class="mt-1 text-sm text-white/55">
          Speichere nach dem Spiel dein Resultat – dann siehst du hier Verlauf, Bahnen-Heatmap,
          Rekorde und Abzeichen.
        </p>
        <router-link to="/neu" class="btn btn-primary w-full mt-4">Neues Spiel</router-link>
      </section>

      <div v-else class="mt-4">
        <StatsOverview v-if="tab === 'overview'" :games="statsStore.games" />
        <template v-else-if="tab === 'holes'">
          <HoleStats :stats="statsStore.stats" />
          <router-link to="/bahnen" class="btn btn-ghost w-full mt-4 !py-3">
            <AppIcon name="flag" :size="18" /> Bahn-Infos: Fotos, Tipps &amp; Klub-Schnitt
          </router-link>
        </template>
        <BadgeGrid v-else-if="tab === 'badges'" :badges="statsStore.badges" :highlight="highlight" />
        <ClubPanel v-else-if="tab === 'club'" />
      </div>
    </template>
  </div>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppIcon from '../components/AppIcon.vue'
import HandicapCard from '../components/HandicapCard.vue'
import { useHandicap } from '../composables/useHandicap'
import StatsOverview from '../components/stats/StatsOverview.vue'
import HoleStats from '../components/stats/HoleStats.vue'
import BadgeGrid from '../components/stats/BadgeGrid.vue'
import ClubPanel from '../components/stats/ClubPanel.vue'
import { useStatsStore } from '../stores/stats'
import { track } from '../lib/analytics'
import OfflineNote from '../components/OfflineNote.vue'
import { online } from '../lib/pwa'

const route = useRoute()
const router = useRouter()
const statsStore = useStatsStore()
const { reload: reloadHandicap } = useHandicap()

const tabs = [
  { value: 'overview', label: 'Übersicht', icon: 'chart' },
  { value: 'holes', label: 'Bahnen', icon: 'grid' },
  { value: 'badges', label: 'Abzeichen', icon: 'medal' },
  { value: 'club', label: 'Klub', icon: 'users' },
]
const tab = computed(() =>
  tabs.some((t) => t.value === route.query.tab) ? route.query.tab : 'overview',
)
const highlight = ref(
  typeof route.query.neu === 'string' ? route.query.neu.split(',').filter(Boolean) : [],
)

function selectTab(value) {
  router.replace({ query: value === 'overview' ? {} : { tab: value } })
  track('stats_tab', { tab: value })
}

function reloadAll() {
  statsStore.load(true)
  reloadHandicap()
}

onMounted(() => {
  track('stats_tab', { tab: tab.value })
  statsStore.load()
})
// Back online: replace the cached list with the server state.
watch(online, (v) => v && statsStore.load(true))
</script>

<style scoped>
@reference "../style.css";
.tabs { @apply grid grid-cols-4 gap-1 rounded-2xl bg-white/[0.07] ring-1 ring-white/10 p-1; }
.tab {
  @apply flex flex-col items-center gap-1 rounded-xl py-2 text-[11px] font-bold text-white/55 transition;
}
.tab.on { @apply bg-sun text-ink shadow-md shadow-sun/20; }
.skeleton { @apply rounded-3xl bg-white/[0.06] animate-pulse; }
</style>
