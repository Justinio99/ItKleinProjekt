<template>
  <div>
    <OfflineNote v-if="!online && !seasons.length" class="mt-8">Offline – die Jahreswertung kann erst mit Internetverbindung geladen werden.</OfflineNote>
    <p v-else-if="loading" class="mt-10 text-center text-white/50">Lade Saisons…</p>
    <p v-else-if="error" class="mt-10 text-center text-brand font-bold">{{ error }}</p>

    <template v-else>
      <!-- No season yet -->
      <div v-if="!seasons.length" class="glass mt-5 p-6 text-center text-white/55">
        <AppIcon name="medal" :size="40" class="mx-auto mb-2 opacity-60" />
        <p class="font-display font-bold text-white/80">Noch keine Saison</p>
        <p class="text-sm mt-1">
          {{ manage ? 'Erstelle die erste Saison und ordne ihr Turniere zu.' : 'Sobald der Vorstand eine Saison eröffnet, erscheint die Jahreswertung hier.' }}
        </p>
        <router-link v-if="manage" to="/saisons/neu" class="btn btn-sun !py-2.5 !px-4 text-sm mt-4 inline-flex">
          <AppIcon name="plus" :size="18" /> Saison erstellen
        </router-link>
      </div>

      <template v-else>
        <!-- Season switcher + archive -->
        <div class="mt-5 flex items-center gap-2" data-testid="season-switcher">
          <div class="chips" role="tablist" aria-label="Saison wählen">
            <button
              v-for="s in activeSeasons"
              :key="s.id"
              type="button"
              role="tab"
              class="chip-btn"
              :class="{ on: s.id === current?.id }"
              :aria-selected="s.id === current?.id"
              @click="select(s.id)"
            >{{ s.name }}</button>
            <span v-if="closedSeasons.length" class="chip-sep" aria-hidden="true"></span>
            <button
              v-if="closedSeasons.length"
              type="button"
              class="chip-btn archive"
              :class="{ on: showArchive || current?.status === 'abgeschlossen' }"
              :aria-expanded="showArchive"
              @click="showArchive = !showArchive"
            >
              <AppIcon name="lock" :size="13" /> Archiv ({{ closedSeasons.length }})
            </button>
          </div>
          <router-link v-if="manage" to="/saisons/neu" class="icon-btn !h-9 !w-9 shrink-0" aria-label="Neue Saison">
            <AppIcon name="plus" :size="18" />
          </router-link>
        </div>
        <div v-if="showArchive" class="chips mt-2 anim-pop">
          <button
            v-for="s in closedSeasons"
            :key="s.id"
            type="button"
            class="chip-btn"
            :class="{ on: s.id === current?.id }"
            @click="select(s.id)"
          >{{ s.name }}</button>
        </div>

        <!-- Season header -->
        <section v-if="current" class="glass mt-4 p-4">
          <div class="flex items-start justify-between gap-3">
            <div class="min-w-0">
              <h2 class="font-display text-2xl font-bold leading-tight">{{ current.name }}</h2>
              <p class="text-xs text-white/55 mt-1">{{ formatRange(current) }}</p>
            </div>
            <span class="chip" :class="current.status === 'aktiv' ? 'chip-aktiv' : 'chip-closed'">
              {{ SEASON_STATUS_LABELS[current.status] || current.status }}
            </span>
          </div>
          <p class="mt-2 text-xs text-white/50">{{ schemeLabel(current) }}</p>
          <div v-if="manage" class="mt-3 flex flex-wrap gap-2">
            <router-link :to="`/saisons/${current.id}/bearbeiten`" class="pill">Bearbeiten</router-link>
            <button type="button" class="pill" :disabled="busy" @click="toggleStatus">
              {{ current.status === 'aktiv' ? 'Saison abschliessen' : 'Saison wieder öffnen' }}
            </button>
          </div>
        </section>

        <p v-if="!online && !dataLoading" class="mt-4 rounded-2xl bg-[#ff8b84]/10 px-4 py-2.5 text-center text-sm text-[#ffd9d6]">Offline – angezeigt wird der zuletzt geladene Stand der Wertung.</p>
        <p v-if="dataLoading" class="mt-8 text-center text-white/50">Lade Wertung…</p>
        <p v-else-if="dataError" class="mt-8 text-center text-brand font-bold">{{ dataError }}</p>

        <template v-else-if="current">
          <label v-if="hasUncounted" class="mt-3 flex items-center gap-2 px-1 text-xs text-white/60">
            <input v-model="includeOpen" type="checkbox" class="accent-[#ffd23f]" />
            Laufende Turniere vorläufig einrechnen
          </label>

          <!-- Podium -->
          <div v-if="podium.length" class="glass !px-3 !pt-3 !pb-3 overflow-visible mt-4" data-testid="season-podium">
            <Podium :key="`${current.id}:${includeOpen}`" :ranking="podium" unit="Punkte" />
          </div>

          <!-- Ranking -->
          <section class="glass mt-4 p-3" data-testid="season-ranking">
            <div class="flex items-center justify-between px-1 pb-2">
              <h2 class="font-display text-lg font-bold">Jahreswertung</h2>
              <span v-if="includeOpen && hasUncounted" class="text-[10px] font-bold uppercase tracking-wider text-sun">vorläufig</span>
            </div>
            <p v-if="!standings.rows.length" class="py-6 text-center text-sm text-white/50">
              Noch keine bestätigten Resultate in abgeschlossenen Turnieren.
            </p>
            <ol class="space-y-2">
              <li v-for="r in standings.rows" :key="r.uid">
                <button
                  type="button"
                  class="row"
                  :class="[r.rank <= 3 ? `top-${r.rank}` : 'bg-white/5', { me: r.uid === meUid }]"
                  :aria-expanded="open === r.uid"
                  @click="open = open === r.uid ? null : r.uid"
                >
                  <span class="rank-pill" :class="r.rank <= 3 ? `rank-${r.rank}` : ''">{{ r.rank }}</span>
                  <span class="flex-1 min-w-0 text-left">
                    <span class="block truncate font-display font-bold">
                      {{ r.displayName }}<span v-if="r.uid === meUid" class="text-sun"> · Du</span>
                    </span>
                    <span class="block text-[11px] text-white/50">
                      {{ r.played }} Turnier{{ r.played === 1 ? '' : 'e' }}
                      · {{ r.wins }} Sieg{{ r.wins === 1 ? '' : 'e' }}
                      · Beste: {{ r.bestPlace }}. Platz
                    </span>
                  </span>
                  <span class="text-right">
                    <span class="block font-display text-xl font-bold tabular-nums leading-none">{{ fmt(r.points) }}</span>
                    <span class="block text-[10px] text-white/45 mt-0.5">Punkte</span>
                  </span>
                </button>

                <ul v-if="open === r.uid" class="mt-1.5 mb-1 ml-11 space-y-1.5 anim-pop">
                  <li
                    v-for="x in r.results"
                    :key="x.tid"
                    class="flex items-center gap-2 rounded-xl bg-white/[0.04] px-3 py-2 text-sm"
                    :class="{ 'opacity-50': !x.counted }"
                  >
                    <span class="w-2 h-2 rounded-full shrink-0" :class="x.counted ? 'bg-mint' : 'bg-white/20'"></span>
                    <span class="flex-1 min-w-0">
                      <router-link :to="`/turniere/${x.tid}`" class="block truncate text-white/80">{{ x.name }}</router-link>
                      <span class="block text-[11px] text-white/45">
                        {{ x.place }}. Platz<template v-if="x.tied > 1"> (geteilt)</template>
                        <template v-if="x.score != null"> · {{ x.scoreIsAvg ? 'Ø ' : '' }}{{ x.score }} Schläge</template>
                        <template v-if="!x.counted"> · zählt nicht (nur die besten {{ standings.scheme.bestOf }})</template>
                      </span>
                    </span>
                    <span class="font-display font-bold tabular-nums">+{{ fmt(x.points) }}</span>
                  </li>
                  <li v-if="r.droppedCount" class="text-[10px] text-white/40 pl-1">
                    Gestrichene Resultate zählen nicht für die Punkte.
                  </li>
                </ul>
              </li>
            </ol>
            <p v-if="standings.rows.length" class="mt-3 px-1 text-[11px] text-white/40">
              Es zählen nur bestätigte Runden. Gleicher Platz im Turnier = Punkte werden geteilt.
              Bei Punktgleichheit entscheiden Siege, dann der beste Platz.
            </p>
          </section>

          <!-- Tournaments of this season -->
          <section class="mt-5">
            <h3 class="sec-title">Turniere der Saison</h3>
            <p v-if="!standings.tournaments.length" class="glass mt-2 p-4 text-sm text-white/55 text-center">
              Noch kein Turnier zugeordnet.
              <template v-if="manage"> Wähle beim Erstellen oder Bearbeiten eines Turniers die Saison.</template>
            </p>
            <ul v-else class="mt-2 space-y-1.5">
              <li v-for="t in standings.tournaments" :key="t.id">
                <router-link :to="`/turniere/${t.id}`" class="glass flex items-center gap-3 px-3.5 py-2.5 text-sm">
                  <span class="flex-1 min-w-0 truncate font-display font-bold">{{ t.name }}</span>
                  <span class="text-[11px] font-semibold" :class="t.counted ? 'text-mint' : 'text-white/45'">
                    {{ t.counted ? `${t.players} Teilnehmer` : t.status === 'geplant' ? 'geplant' : 'läuft – zählt nach Abschluss' }}
                  </span>
                  <AppIcon name="right" :size="16" class="text-white/35" />
                </router-link>
              </li>
            </ul>
          </section>

        </template>
      </template>
    </template>
  </div>
</template>

<script setup>
import OfflineNote from './OfflineNote.vue'
import { online } from '../lib/pwa'
import { computed, onMounted, ref, watch } from 'vue'
import AppIcon from './AppIcon.vue'
import { trackFeature } from '../stores/badges'
import Podium from './Podium.vue'
import { formatRange } from '../lib/tournaments'
import {
  SEASON_STATUS,
  SEASON_STATUS_LABELS,
  computeStandings,
  listSeasons,
  loadSeasonData,
  pickDefaultSeason,
  schemeLabel,
  setSeasonStatus,
} from '../lib/season'
import { confirmDialog } from '../lib/dialog'
import { useAuthStore } from '../stores/auth'
import { useRole } from '../composables/useRole'

const auth = useAuthStore()
const { can } = useRole()
const manage = computed(() => can('tournament.manage'))
const meUid = computed(() => auth.user?.uid || '')

const seasons = ref([])
const currentId = ref('')
const loading = ref(true)
const error = ref('')
const data = ref({ tournaments: [], entriesByTid: {} })
const dataLoading = ref(false)
const dataError = ref('')
const showArchive = ref(false)
const includeOpen = ref(false)
const open = ref(null)
const busy = ref(false)

const byYear = (a, b) => (b.year || 0) - (a.year || 0) || a.name.localeCompare(b.name, 'de-CH')
const activeSeasons = computed(() => seasons.value.filter((s) => s.status === SEASON_STATUS.active).sort(byYear))
const closedSeasons = computed(() => seasons.value.filter((s) => s.status !== SEASON_STATUS.active).sort(byYear))
const current = computed(() => seasons.value.find((s) => s.id === currentId.value) || null)

const standings = computed(() =>
  computeStandings({
    season: current.value,
    tournaments: data.value.tournaments,
    entriesByTid: data.value.entriesByTid,
    options: { includeOpen: includeOpen.value },
  }),
)
const hasUncounted = computed(() => standings.value.tournaments.some((t) => !t.counted) || (includeOpen.value && data.value.tournaments.some((t) => t.status !== 'abgeschlossen')))
const podium = computed(() =>
  standings.value.rows
    .filter((r) => r.rank <= 3)
    .slice(0, 3)
    .map((r, i) => ({ id: i + 1, name: r.displayName, result: r.points, rank: r.rank })),
)

// Swiss format: decimal point, at most 2 decimals
const fmt = (n) => String(Math.round(n * 100) / 100)

async function loadData() {
  if (!current.value) return
  dataLoading.value = true
  dataError.value = ''
  open.value = null
  try {
    data.value = await loadSeasonData(current.value.id)
  } catch (e) {
    dataError.value = 'Wertung konnte nicht geladen werden: ' + (e?.message || 'unbekannter Fehler')
  } finally {
    dataLoading.value = false
  }
}

function select(id) {
  currentId.value = id
}
watch(currentId, () => {
  includeOpen.value = false
  loadData()
})

async function load(keepId = '') {
  seasons.value = await listSeasons()
  const keep = seasons.value.find((s) => s.id === keepId)
  const pick = keep || pickDefaultSeason(seasons.value)
  currentId.value = pick?.id || ''
  showArchive.value = pick?.status === SEASON_STATUS.closed
}

async function toggleStatus() {
  const s = current.value
  const closing = s.status === SEASON_STATUS.active
  const ok = await confirmDialog({
    title: closing ? 'Saison abschliessen?' : 'Saison wieder öffnen?',
    text: closing
      ? `«${s.name}» wandert ins Archiv. Der Saison können keine neuen Turniere mehr zugeordnet werden.`
      : `«${s.name}» ist danach wieder laufend.`,
    confirmText: closing ? 'Abschliessen' : 'Wieder öffnen',
  })
  if (!ok) return
  busy.value = true
  try {
    await setSeasonStatus(s.id, closing ? SEASON_STATUS.closed : SEASON_STATUS.active)
    await load(s.id)
  } catch (e) {
    dataError.value = 'Status konnte nicht geändert werden: ' + (e?.message || 'unbekannter Fehler')
  } finally {
    busy.value = false
  }
}

// Back online: fetch the seasons / standings that could not be loaded before.
watch(online, (v) => {
  if (!v) return
  if (!seasons.value.length) {
    loading.value = true
    error.value = ''
    load()
      .catch((e) => (error.value = 'Saisons konnten nicht geladen werden: ' + (e?.message || 'unbekannter Fehler')))
      .finally(() => (loading.value = false))
  } else loadData()
})

onMounted(async () => {
  trackFeature('season_view')
  try {
    await auth.ready()
    await load(new URLSearchParams(location.search).get('saison') || '')
  } catch (e) {
    error.value = 'Saisons konnten nicht geladen werden: ' + (e?.message || 'unbekannter Fehler')
  } finally {
    loading.value = false
  }
})
</script>

<style scoped>
@reference "../style.css";
.chips {
  @apply flex flex-1 min-w-0 items-center gap-2 overflow-x-auto pb-0.5;
  scrollbar-width: none;
}
.chips::-webkit-scrollbar {
  display: none;
}
.chip-btn {
  @apply shrink-0 inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-bold bg-white/[0.07] text-white/65 ring-1 ring-white/10 transition active:scale-95;
}
.chip-btn.on {
  @apply bg-sun text-ink ring-sun/60 shadow-md shadow-sun/20;
}
.chip-sep {
  @apply h-5 w-px shrink-0 bg-white/15;
}
.chip {
  @apply shrink-0 inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider ring-1;
}
.chip-aktiv { @apply bg-mint/15 text-mint ring-mint/35; }
.chip-closed { @apply bg-white/8 text-white/55 ring-white/15; }
.pill {
  @apply inline-flex items-center gap-1.5 rounded-full bg-white/10 ring-1 ring-white/10 px-3.5 py-2 text-xs font-bold disabled:opacity-50;
}
.sec-title {
  @apply px-1 text-[11px] font-bold uppercase tracking-wider text-white/50;
}
.row {
  @apply w-full flex items-center gap-3 rounded-2xl px-3 py-2.5 transition active:scale-[0.99];
}
.row.me {
  box-shadow: inset 3px 0 0 #ffd23f;
}
.top-1 { @apply bg-sun/15 ring-1 ring-sun/40; }
.top-2 { @apply bg-[#c9d1da]/10 ring-1 ring-[#c9d1da]/30; }
.top-3 { @apply bg-[#e09a5c]/10 ring-1 ring-[#e09a5c]/30; }
.rank-pill {
  @apply h-8 w-8 shrink-0 rounded-full grid place-items-center font-display font-bold text-sm bg-white/10 text-white/80;
}
.rank-1 { @apply bg-sun text-ink; }
.rank-2 { @apply bg-[#c9d1da] text-ink; }
.rank-3 { @apply bg-[#e09a5c] text-ink; }
</style>
