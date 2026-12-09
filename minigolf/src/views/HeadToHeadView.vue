<template>
  <div class="page">
    <header class="flex items-center gap-3">
      <router-link :to="backTo" class="icon-btn" :aria-label="targetUid ? 'Anderes Mitglied wählen' : 'Zurück zur Klub-Rangliste'">
        <AppIcon name="left" :size="22" />
      </router-link>
      <div class="min-w-0">
        <p class="kicker">Kopf an Kopf</p>
        <h1 class="text-3xl font-bold">Direktvergleich</h1>
      </div>
    </header>

    <OfflineNote v-if="!online" class="mt-4">
      Offline – {{ statsStore.clubLoaded ? 'du siehst den zuletzt geladenen Stand der Klub-Rangliste.' : 'der Direktvergleich braucht die Klub-Rangliste, die auf diesem Gerät noch nicht gespeichert ist.' }}
    </OfflineNote>

    <div v-if="loading" class="mt-6 space-y-3" aria-busy="true">
      <div class="skeleton h-28"></div>
      <div class="skeleton h-60"></div>
      <p class="text-center text-sm text-white/45">Lade Vergleich…</p>
    </div>

    <section v-else-if="statsStore.clubLocked" class="glass mt-5 p-6 text-center">
      <AppIcon name="users" :size="34" class="mx-auto mb-2 text-sun/80" />
      <p class="font-display text-lg font-bold">Direktvergleich wird bald freigeschaltet</p>
    </section>

    <p v-else-if="statsStore.clubError && !statsStore.clubLoaded" class="mt-8 text-center font-bold text-brand">{{ statsStore.clubError }}</p>

    <p v-else-if="!statsStore.clubLoaded && !online" class="glass mt-5 p-5 text-center text-sm text-white/65">
      Sobald du wieder online bist, kannst du dich hier mit anderen Klubmitgliedern vergleichen.
    </p>

    <!-- ======================= Picker: /vergleich ======================= -->
    <template v-else-if="!targetUid">
      <section class="glass mt-5 p-4">
        <h2 class="font-display text-lg font-bold">Mit wem möchtest du dich vergleichen?</h2>
        <p class="mt-1 text-xs text-white/50">
          Zur Auswahl stehen nur Mitglieder, die bei der Klub-Rangliste mitmachen.
        </p>
        <input
          v-if="members.length > 6"
          v-model="q"
          type="search"
          class="input mt-3 !py-2.5"
          placeholder="Mitglied suchen"
          aria-label="Mitglied suchen"
        />
        <p v-if="!members.length" class="mt-5 mb-1 text-center text-sm text-white/55">
          Noch keine anderen Mitglieder in der Klub-Rangliste.
        </p>
        <ul v-else class="mt-3 space-y-1.5">
          <li v-for="m in filtered" :key="m.uid">
            <router-link :to="`/vergleich/${encodeURIComponent(m.uid)}`" class="pick">
              <span class="av" aria-hidden="true">{{ initials(m.displayName) }}</span>
              <span class="min-w-0 flex-1 truncate font-bold">{{ m.displayName }}</span>
              <span class="text-xs text-white/45 tabular-nums">{{ m.avg ?? '–' }} Ø · {{ m.rounds }} Rd.</span>
              <AppIcon name="right" :size="18" class="shrink-0 text-white/40" />
            </router-link>
          </li>
        </ul>
        <p v-if="members.length && !filtered.length" class="mt-4 text-center text-sm text-white/50">Kein Mitglied gefunden.</p>
      </section>
      <p v-if="!myPublic" class="glass mt-4 p-3 text-xs leading-snug text-white/60">
        <AppIcon name="info" :size="14" class="mr-1 inline-block align-[-2px]" />
        Du bist selbst nicht in der Klub-Rangliste. Der Vergleich nutzt dann deine eigenen gespeicherten Runden –
        für andere bleibst du unsichtbar.
      </p>
    </template>

    <!-- ======================= Comparison: /vergleich/:uid ======================= -->
    <template v-else-if="isSelf">
      <section class="glass mt-5 p-6 text-center">
        <p class="font-display text-lg font-bold">Das bist du selbst 🙂</p>
        <p class="mt-1 text-sm text-white/55">Wähle ein anderes Mitglied für den Direktvergleich.</p>
        <router-link to="/vergleich" class="btn btn-sun w-full mt-4">Mitglied wählen</router-link>
      </section>
    </template>

    <template v-else-if="!opponent">
      <section class="glass mt-5 p-6 text-center">
        <p class="font-display text-lg font-bold">Nicht vergleichbar</p>
        <p class="mt-1 text-sm text-white/55">
          Dieses Mitglied macht nicht (mehr) bei der Klub-Rangliste mit oder hat noch keine Runde gespeichert.
        </p>
        <router-link to="/vergleich" class="btn btn-sun w-full mt-4">Anderes Mitglied wählen</router-link>
      </section>
    </template>

    <template v-else>
      <!-- VS header -->
      <section class="glass mt-5 p-4">
        <div class="vs-head">
          <div class="side">
            <span class="av av-me" aria-hidden="true">{{ initials(me.name) }}</span>
            <p class="nm text-sun">{{ me.name }}</p>
          </div>
          <span class="vs-badge" aria-hidden="true">VS</span>
          <div class="side">
            <span class="av av-them" aria-hidden="true">{{ initials(them.name) }}</span>
            <p class="nm">{{ them.name }}</p>
          </div>
        </div>
        <p class="summary mt-4" role="status">{{ cmp.summary }}</p>
        <div v-if="cmp.comparable" class="score mt-3" :aria-label="`Bahnen gewonnen: du ${cmp.meBetter}, ${them.name} ${cmp.themBetter}, gleichauf ${cmp.ties}`">
          <span v-if="cmp.meBetter" class="sc me" :style="{ flexGrow: cmp.meBetter }">{{ cmp.meBetter }}</span>
          <span v-if="cmp.ties" class="sc tie" :style="{ flexGrow: cmp.ties }">{{ cmp.ties }}</span>
          <span v-if="cmp.themBetter" class="sc them" :style="{ flexGrow: cmp.themBetter }">{{ cmp.themBetter }}</span>
        </div>
        <div class="mt-2 flex justify-between text-[11px] font-bold text-white/50">
          <span class="flex items-center gap-1.5"><i class="sw bg-sun"></i>Du besser</span>
          <span v-if="cmp.ties" class="flex items-center gap-1.5"><i class="sw bg-white/30"></i>Gleichauf</span>
          <span class="flex items-center gap-1.5"><i class="sw bg-sky"></i>{{ them.name }} besser</span>
        </div>
      </section>

      <p v-if="!myPublic" class="glass mt-4 p-3 text-xs leading-snug text-white/60">
        <AppIcon name="info" :size="14" class="mr-1 inline-block align-[-2px]" />
        <template v-if="mySource !== 'none'">
          Du bist nicht in der Klub-Rangliste: Deine Seite zeigt deine eigenen gespeicherten Runden. Andere sehen dich dort nicht.
        </template>
        <template v-else>
          Du hast noch keine gespeicherte Runde – speichere eine Runde, um dich zu vergleichen.
        </template>
        <router-link :to="{ path: '/statistik', query: { tab: 'club' } }" class="font-bold text-sun underline">Zur Klub-Rangliste</router-link>
      </p>

      <!-- Metrics -->
      <section class="glass mt-4 p-4">
        <h2 class="font-display text-lg font-bold">Übersicht</h2>
        <table class="cmp mt-3">
          <thead>
            <tr>
              <th class="c-me" scope="col">{{ me.name }}</th>
              <th scope="col"><span class="sr-only">Kennzahl</span></th>
              <th class="c-them" scope="col">{{ them.name }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="m in metrics" :key="m.key">
              <td class="val" :class="{ win: m.winner === 'me' }">{{ fmt(m.key, m.me) }}</td>
              <th class="lbl" scope="row">{{ m.label }}</th>
              <td class="val" :class="{ win: m.winner === 'them' }">{{ fmt(m.key, m.them) }}</td>
            </tr>
          </tbody>
        </table>
        <p class="mt-2 text-[11px] leading-snug text-white/45">
          Grün = besser.
          <template v-if="metrics.some((m) => m.key === 'handicap')">
            Das Handicap anderer Mitglieder ist nicht öffentlich und wird deshalb nicht angezeigt.
          </template>
        </p>
      </section>

      <!-- Per hole -->
      <section class="glass mt-4 p-4">
        <h2 class="font-display text-lg font-bold">Bahn für Bahn</h2>
        <p class="text-xs text-white/45">Ø Schläge pro Bahn · hervorgehoben = besser</p>
        <table class="cmp holes mt-3">
          <thead>
            <tr>
              <th scope="col" class="bh">Bahn</th>
              <th class="c-me" scope="col">{{ me.name }}</th>
              <th class="c-them" scope="col">{{ them.name }}</th>
              <th scope="col" class="dh">Diff.</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="h in cmp.holes" :key="h.hole">
              <th class="bh" scope="row">{{ h.hole }}</th>
              <td class="val" :class="{ win: h.winner === 'me', tie: h.winner === 'tie' }">{{ h.me ?? '–' }}</td>
              <td class="val" :class="{ win: h.winner === 'them', tie: h.winner === 'tie' }">{{ h.them ?? '–' }}</td>
              <td class="dh" :class="diffClass(h)">{{ h.diff }}</td>
            </tr>
          </tbody>
        </table>
        <p class="mt-2 text-[11px] text-white/45">Diff. = dein Ø minus {{ them.name }} Ø (negativ = du bist besser).</p>
      </section>

      <router-link to="/vergleich" class="btn btn-ghost w-full mt-4">
        <AppIcon name="users" :size="18" /> Anderes Mitglied vergleichen
      </router-link>
    </template>
  </div>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import AppIcon from '../components/AppIcon.vue'
import OfflineNote from '../components/OfflineNote.vue'
import { useStatsStore } from '../stores/stats'
import { trackFeature } from '../stores/badges'
import { useHandicap } from '../composables/useHandicap'
import { formatHandicap } from '../lib/handicap'
import { initials } from '../lib/players'
import { online } from '../lib/pwa'
import {
  comparableMembers,
  compareSides,
  mySource as mySourceOf,
  sideFromOwnStats,
  sideFromPublic,
} from '../lib/headToHead'

const route = useRoute()
const statsStore = useStatsStore()
const { handicap } = useHandicap()

const q = ref('')
const ready = ref(false)

const targetUid = computed(() => (typeof route.params.uid === 'string' ? route.params.uid : ''))
const uid = computed(() => statsStore.uid)
const isSelf = computed(() => Boolean(targetUid.value && targetUid.value === uid.value))
const backTo = computed(() =>
  targetUid.value ? '/vergleich' : { path: '/statistik', query: { tab: 'club' } },
)

async function loadAll() {
  await statsStore.load() // own rounds (own data only) + profile
  await statsStore.loadClub() // opt-in publicStats (server, or local cache when offline)
  ready.value = true
}
onMounted(loadAll)
watch(online, (v) => v && loadAll())
// Switching between users on the same device.
watch(uid, () => loadAll())

const loading = computed(
  () => !ready.value || (statsStore.loading && !statsStore.loaded && !statsStore.clubLoaded),
)

const members = computed(() => comparableMembers(statsStore.club, uid.value))
const filtered = computed(() => {
  const s = q.value.trim().toLowerCase()
  return s ? members.value.filter((m) => m.displayName.toLowerCase().includes(s)) : members.value
})

const myPublicDoc = computed(() => statsStore.club.find((m) => m.uid === uid.value && m.displayName && Number(m.rounds) > 0) || null)
// My club entry is only published while I am opted in (an opt-out deletes it; a cached old copy
// must not count). Otherwise my side comes from my own saved rounds.
const myPublic = computed(() => Boolean(myPublicDoc.value) && statsStore.profile.clubOptIn)
const mySource = computed(() => mySourceOf(statsStore.club, uid.value, statsStore.stats.rounds))

const opponentDoc = computed(() =>
  targetUid.value && !isSelf.value
    ? statsStore.club.find((m) => m.uid === targetUid.value && m.displayName && Number(m.rounds) > 0) || null
    : null,
)
const opponent = computed(() => (opponentDoc.value ? sideFromPublic(opponentDoc.value) : null))

const me = computed(() => {
  const hcp = handicap.value?.value ?? null
  if (myPublic.value) return sideFromPublic(myPublicDoc.value, { name: 'Du', handicap: hcp })
  return sideFromOwnStats(statsStore.stats, { name: 'Du', handicap: hcp })
})
const them = computed(() => opponent.value || sideFromPublic(null))
const cmp = computed(() => compareSides(me.value, them.value))

// Handicap row only when I have one (the opponent's handicap is never public).
const metrics = computed(() =>
  cmp.value.metrics.filter((m) => m.key !== 'handicap' || m.me != null),
)

const fmt = (key, v) => {
  if (v == null) return '–'
  if (key === 'handicap') return formatHandicap(v)
  return String(v)
}
const diffClass = (h) =>
  h.winner === 'me' ? 'text-mint' : h.winner === 'them' ? 'text-[#ff8b84]' : 'text-white/45'

// Badge «Kopf an Kopf»: a comparison with another (opted-in) member is shown.
watch(
  [opponent, loading],
  ([o, l]) => {
    if (o && !l) trackFeature('head_to_head')
  },
  { immediate: true },
)
</script>

<style scoped>
@reference "../style.css";
.skeleton { @apply rounded-3xl bg-white/[0.06] animate-pulse; }
.bg-sky { background: #6cc4ff; }
.pick { @apply flex items-center gap-3 rounded-2xl bg-white/5 px-3 py-2.5 transition active:scale-[0.99] hover:bg-white/10; }
.av {
  @apply grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/15 font-display text-xs font-bold text-white;
}
.av-me { @apply bg-sun text-ink; }
.av-them { background: #6cc4ff; @apply text-ink; }
.vs-head { @apply grid grid-cols-[1fr_auto_1fr] items-center gap-2; }
.side { @apply flex min-w-0 flex-col items-center gap-1.5 text-center; }
.vs-head .av { @apply h-14 w-14 text-base; }
.nm { @apply max-w-full truncate font-display text-base font-bold; }
.vs-badge { @apply font-display text-sm font-bold text-white/45; }
.summary { @apply rounded-2xl bg-white/[0.06] px-3 py-2.5 text-center font-display text-[15px] font-bold; }
.score { @apply flex h-6 gap-1 overflow-hidden rounded-full; }
.sc { @apply grid min-w-7 place-items-center text-xs font-bold text-ink tabular-nums; }
.sc.me { @apply bg-sun; }
.sc.tie { @apply bg-white/30 text-white; }
.sc.them { background: #6cc4ff; }
.sw { @apply inline-block h-2 w-3.5 rounded-full; }
.cmp { @apply w-full border-separate border-spacing-y-1 text-sm; }
.cmp th, .cmp td { @apply px-2 py-2 text-center tabular-nums; }
.cmp thead th { @apply truncate pb-1 text-[11px] font-bold uppercase tracking-wider text-white/50; max-width: 7rem; }
.cmp thead .c-me { @apply text-sun; }
.cmp thead .c-them { color: #6cc4ff; }
.cmp .lbl { @apply w-[34%] text-xs font-bold text-white/60; }
.cmp .val { @apply w-[30%] rounded-xl bg-white/[0.04] font-display text-base font-bold text-white/80; }
.cmp .val.win { @apply bg-mint/20 text-mint ring-1 ring-mint/40; }
.cmp.holes .val { @apply w-[28%]; }
.cmp .bh { @apply w-10 text-xs font-bold text-white/45; }
.cmp .dh { @apply w-12 text-xs font-bold; }
</style>
