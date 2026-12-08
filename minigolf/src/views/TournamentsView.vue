<template>
  <div class="page">
    <header class="flex items-end justify-between gap-3">
      <div>
        <p class="kicker">MC Bern-Waldau</p>
        <h1 class="text-4xl font-bold">Turniere</h1>
      </div>
      <router-link v-if="manage && tab === 'turniere'" to="/turniere/neu" class="btn btn-sun !py-2.5 !px-4 text-sm">
        <AppIcon name="plus" :size="18" /> Neu
      </router-link>
    </header>

    <div class="tabs mt-4" role="tablist" aria-label="Turniere oder Jahreswertung">
      <button
        v-for="x in tabs"
        :key="x.id"
        type="button"
        role="tab"
        class="tab"
        :class="{ on: tab === x.id }"
        :aria-selected="tab === x.id"
        @click="setTab(x.id)"
      >
        <AppIcon :name="x.icon" :size="16" /> {{ x.label }}
      </button>
    </div>

    <SeasonPanel v-if="tab === 'jahreswertung'" />

    <template v-else>

    <p class="mt-2 text-sm text-white/55">
      Spiel deine Runden im Turnierzeitraum und kämpf dich in der Klub-Rangliste nach oben.
    </p>

    <OfflineNote v-if="!online && !list.length" class="mt-8">Offline – Turniere können erst mit Internetverbindung geladen werden.</OfflineNote>
    <p v-else-if="loading" class="mt-10 text-center text-white/50">Lade Turniere…</p>
    <p v-else-if="error" class="mt-10 text-center text-brand font-bold">{{ error }}</p>

    <template v-else>
      <div v-if="!list.length" class="glass mt-5 p-6 text-center text-white/55">
        <AppIcon name="trophy" :size="40" class="mx-auto mb-2 opacity-60" />
        <p class="font-display font-bold text-white/80">Noch keine Turniere</p>
        <p class="text-sm mt-1">
          {{ manage ? 'Erstelle das erste Klub-Turnier.' : 'Sobald der Vorstand ein Turnier eröffnet, erscheint es hier.' }}
        </p>
      </div>

      <ul class="mt-5 space-y-3">
        <li v-for="(t, i) in list" :key="t.id" class="anim-rise" :style="{ animationDelay: `${i * 60}ms` }">
          <router-link :to="`/turniere/${t.id}`" class="glass t-card" :class="{ 'is-open': t.status === 'offen' }">
            <span class="t-ico"><AppIcon name="trophy" :size="22" /></span>
            <span class="flex-1 min-w-0">
              <span class="flex items-center gap-2">
                <span class="font-display text-lg font-bold truncate">{{ t.name }}</span>
              </span>
              <span class="block text-xs text-white/55 mt-0.5">{{ formatRange(t) }}</span>
              <span class="mt-2 flex flex-wrap items-center gap-2">
                <TournamentStatusChip :status="t.status" />
                <span class="text-[11px] font-semibold text-white/45">{{ countedLabel(t.countedRounds) }}</span>
              </span>
            </span>
            <AppIcon name="right" :size="20" class="text-white/35" />
          </router-link>
        </li>
      </ul>
    </template>
    </template>
  </div>
</template>

<script setup>
import OfflineNote from '../components/OfflineNote.vue'
import { online } from '../lib/pwa'
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppIcon from '../components/AppIcon.vue'
import SeasonPanel from '../components/SeasonPanel.vue'
import TournamentStatusChip from '../components/TournamentStatusChip.vue'
import { countedLabel, formatRange, listTournaments } from '../lib/tournaments'
import { useAuthStore } from '../stores/auth'
import { useRole } from '../composables/useRole'

const route = useRoute()
const router = useRouter()
const tabs = [
  { id: 'turniere', label: 'Turniere', icon: 'trophy' },
  { id: 'jahreswertung', label: 'Jahreswertung', icon: 'medal' },
]
const tab = computed(() => (route.query.tab === 'jahreswertung' ? 'jahreswertung' : 'turniere'))
function setTab(id) {
  router.replace({ path: '/turniere', query: id === 'turniere' ? {} : { tab: id } })
}

const auth = useAuthStore()
const { can } = useRole()
const manage = computed(() => can('tournament.manage'))
const list = ref([])
const loading = ref(true)
const error = ref('')

async function load() {
  loading.value = true
  error.value = ''
  try {
    await auth.ready()
    if (online.value) list.value = await listTournaments()
  } catch (e) {
    error.value = 'Turniere konnten nicht geladen werden: ' + (e?.message || 'unbekannter Fehler')
  } finally {
    loading.value = false
  }
}
onMounted(load)
// Reception is back: fetch the list now instead of showing the offline hint forever.
watch(online, (v) => v && !list.value.length && load())
</script>

<style scoped>
@reference "../style.css";
.tabs {
  @apply flex gap-1 rounded-2xl bg-white/[0.07] ring-1 ring-white/10 p-1;
}
.tab {
  @apply flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl px-2 py-2.5 text-sm font-bold text-white/55 transition;
}
.tab.on {
  @apply bg-sun text-ink shadow-md shadow-sun/20;
}
.t-card {
  @apply flex items-center gap-3.5 p-4 transition active:scale-[0.98];
}
.t-card.is-open {
  @apply ring-mint/30;
  background-image: linear-gradient(135deg, rgba(61, 220, 151, 0.1), transparent 60%);
}
.t-ico {
  @apply h-12 w-12 shrink-0 rounded-2xl grid place-items-center bg-sun/15 text-sun ring-1 ring-sun/25;
}
</style>
