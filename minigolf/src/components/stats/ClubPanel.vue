<template>
  <div>
    <ClubOptInCard />

    <!-- Leaderboard -->
    <section class="glass mt-4 p-4">
      <div class="flex items-center justify-between gap-2">
        <h2 class="font-display text-lg font-bold">Klub-Rangliste</h2>
        <span v-if="!statsStore.clubLocked" class="text-xs text-white/45">{{ board.length }} Mitglieder</span>
      </div>
      <div v-if="!statsStore.clubLocked" class="seg-wrap mt-3" role="tablist" aria-label="Sortierung">
        <button
          v-for="o in sorts"
          :key="o.value"
          type="button"
          role="tab"
          class="seg-btn"
          :class="{ on: sortBy === o.value }"
          :aria-selected="sortBy === o.value"
          @click="sortBy = o.value"
        >{{ o.label }}</button>
      </div>
      <p v-if="statsStore.clubError" class="mt-4 text-sm text-[#ff8b84]">{{ statsStore.clubError }}</p>
      <div v-else-if="statsStore.clubLocked" class="mt-4 rounded-2xl bg-white/5 px-4 py-6 text-center">
        <AppIcon name="users" :size="34" class="mx-auto mb-2 text-sun/80" />
        <p class="font-display text-lg font-bold">Klub-Rangliste wird bald freigeschaltet</p>
        <p class="mt-1 text-sm text-white/55">
          Wenn du oben schon mitmachst, ist deine Einstellung gespeichert – du erscheinst automatisch.
        </p>
      </div>
      <p v-else-if="!statsStore.clubLoaded && !online" class="mt-6 rounded-2xl bg-[#ff8b84]/10 px-4 py-4 text-center text-sm text-[#ffd9d6]">Offline – die Klub-Rangliste wird mit Internetverbindung geladen.</p>
      <p v-else-if="!statsStore.clubLoaded" class="mt-6 text-center text-white/50">Lade Rangliste…</p>
      <p v-else-if="!board.length" class="mt-6 mb-2 text-center text-white/50">
        Noch niemand in der Rangliste. Sei die/der Erste!
      </p>
      <template v-else-if="board.length">
      <router-link v-if="hasOthers" to="/vergleich" class="btn btn-ghost w-full mt-3 !py-2.5 text-sm">
        <AppIcon name="users" :size="18" /> Vergleichen: Kopf an Kopf mit einem Mitglied
      </router-link>
      <p v-if="hasOthers" class="mt-2 text-center text-[11px] text-white/45">Tippe auf ein Mitglied, um dich direkt mit ihm zu vergleichen.</p>
      <ol class="mt-3 space-y-1.5">
        <li
          v-for="r in board"
          :key="r.uid"
          class="relative flex items-center gap-3 rounded-2xl px-3 py-2.5"
          :class="r.uid === uid ? 'bg-sun/15 ring-1 ring-sun/40' : 'bg-white/5'"
        >
          <router-link
            v-if="r.uid !== uid"
            :to="`/vergleich/${encodeURIComponent(r.uid)}`"
            class="row-link"
            :aria-label="`Mit ${r.displayName} vergleichen`"
          ></router-link>
          <span class="rank" :class="`rank-${Math.min(r.rank, 4)}`">{{ r.rank }}</span>
          <span class="flex-1 min-w-0 truncate font-bold">
            {{ r.displayName }}<span v-if="r.uid === uid" class="text-sun text-xs"> (du)</span>
          </span>
          <span class="num" :class="{ hi: sortBy === 'avg' }">{{ r.avg ?? '–' }}<small>Ø</small></span>
          <span class="num" :class="{ hi: sortBy === 'best' }">{{ r.best ?? '–' }}<small>Best</small></span>
          <span class="num" :class="{ hi: sortBy === 'rounds' }">{{ r.rounds }}<small>Rd.</small></span>
          <AppIcon v-if="r.uid !== uid" name="right" :size="16" class="shrink-0 text-white/35" />
          <span v-else class="w-4 shrink-0" aria-hidden="true"></span>
        </li>
      </ol>
      </template>
    </section>

    <!-- Me vs club -->
    <section v-if="clubHoleAvg && myStats.holesPlayed" class="glass mt-4 p-4">
      <h2 class="font-display text-lg font-bold">Ich vs. Klub</h2>
      <p class="text-xs text-white/45">Ø Schläge pro Bahn · grün = besser als der Klub</p>
      <div class="mt-3 flex items-center gap-4 text-[11px] font-bold text-white/60">
        <span class="flex items-center gap-1.5"><i class="sw bg-sun"></i>Ich</span>
        <span class="flex items-center gap-1.5"><i class="sw bg-white/40"></i>Klub-Ø</span>
        <span class="ml-auto">Gesamt: {{ myStats.avg ?? '–' }} vs. {{ clubAvg ?? '–' }}</span>
      </div>
      <ul class="mt-3 space-y-1.5">
        <li v-for="(c, i) in clubHoleAvg" :key="i" class="vs">
          <span class="h">{{ i + 1 }}</span>
          <span class="bars">
            <i class="me" :style="{ width: barW(myStats.holeAvg[i]) }"></i>
            <i class="club" :style="{ width: barW(c) }"></i>
          </span>
          <span class="d" :class="diffClass(myStats.holeAvg[i], c)">{{ diffText(myStats.holeAvg[i], c) }}</span>
        </li>
      </ul>
    </section>
  </div>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import AppIcon from '../AppIcon.vue'
import ClubOptInCard from './ClubOptInCard.vue'
import { useStatsStore } from '../../stores/stats'
import { trackFeature } from '../../stores/badges'
import { HOLE_COUNT, MAX_HITS } from '../../lib/constants'
import { online } from '../../lib/pwa'

const statsStore = useStatsStore()
const uid = computed(() => statsStore.uid)
const myStats = computed(() => statsStore.stats)

onMounted(async () => {
  await statsStore.loadClub()
  // Looking at the club comparison with real data counts as using the feature.
  if (statsStore.club.length) trackFeature('club_compare')
})
// Back online: load the ranking that could not be fetched before.
watch(online, async (v) => {
  if (!v) return
  await statsStore.loadClub()
  if (statsStore.club.length) trackFeature('club_compare')
})

const hasOthers = computed(() => board.value.some((r) => r.uid !== uid.value))

const sorts = [
  { value: 'avg', label: 'Ø Schläge' },
  { value: 'best', label: 'Bestes' },
  { value: 'rounds', label: 'Runden' },
]
const sortBy = ref('avg')
const board = computed(() => {
  const key = sortBy.value
  const asc = key !== 'rounds'
  const v = (x) => (x[key] == null ? (asc ? Infinity : -Infinity) : Number(x[key]))
  const list = [...statsStore.club].sort((a, b) => (asc ? v(a) - v(b) : v(b) - v(a)))
  let rank = 0
  return list.map((x, i) => {
    if (i === 0 || v(x) !== v(list[i - 1])) rank = i + 1
    return { ...x, rank }
  })
})

// Club average per hole, weighted by the number of rounds of each member.
const clubHoleAvg = computed(() => {
  if (!statsStore.club.length) return null
  const sum = Array(HOLE_COUNT).fill(0)
  const w = Array(HOLE_COUNT).fill(0)
  statsStore.club.forEach((m) => {
    const n = Number(m.rounds) || 1
    ;(m.holeAvg || []).forEach((a, i) => {
      if (a == null || i >= HOLE_COUNT) return
      sum[i] += a * n
      w[i] += n
    })
  })
  if (!w.some(Boolean)) return null
  return sum.map((s, i) => (w[i] ? Math.round((s / w[i]) * 10) / 10 : null))
})
const clubAvg = computed(() => {
  const m = statsStore.club.filter((x) => x.avg != null)
  if (!m.length) return null
  const n = m.reduce((a, x) => a + (Number(x.rounds) || 1), 0)
  return Math.round((m.reduce((a, x) => a + x.avg * (Number(x.rounds) || 1), 0) / n) * 10) / 10
})

const barW = (v) => (v == null ? '0%' : `${Math.min(100, (v / MAX_HITS) * 100 * 1.6)}%`)
const diffText = (me, club) => {
  if (me == null || club == null) return '–'
  const d = Math.round((me - club) * 10) / 10
  return d === 0 ? '±0' : d > 0 ? `+${d}` : `${d}`
}
const diffClass = (me, club) => {
  if (me == null || club == null) return 'text-white/40'
  return me < club ? 'text-mint' : me > club ? 'text-[#ff8b84]' : 'text-white/60'
}
</script>

<style scoped>
@reference "../../style.css";
.seg-wrap { @apply flex gap-1 rounded-2xl bg-white/[0.07] ring-1 ring-white/10 p-1; }
.seg-btn { @apply flex-1 rounded-xl px-2 py-2 text-[13px] font-bold text-white/55 transition; }
.seg-btn.on { @apply bg-sun text-ink shadow-md shadow-sun/20; }
.rank { @apply h-7 w-7 shrink-0 rounded-full grid place-items-center font-display font-bold text-xs bg-white/10 text-white/80; }
.rank-1 { @apply bg-sun text-ink; }
.rank-2 { @apply bg-[#c9d1da] text-ink; }
.rank-3 { @apply bg-[#e09a5c] text-ink; }
.num { @apply w-10 text-right font-display font-bold tabular-nums text-white/60 leading-none; }
.num small { @apply block text-[9px] font-bold uppercase tracking-wider text-white/35 mt-0.5; }
.num.hi { @apply text-white text-lg; }
.sw { @apply inline-block h-2 w-3.5 rounded-full; }
.vs { @apply flex items-center gap-2; }
.vs .h { @apply w-5 text-right text-[11px] font-bold text-white/45 tabular-nums; }
.vs .bars { @apply flex-1 flex flex-col gap-[3px]; }
.vs .bars i { @apply block h-[7px] rounded-full; }
.vs .bars .me { @apply bg-sun; }
.vs .bars .club { @apply bg-white/35; }
.row-link { @apply absolute inset-0 rounded-2xl; }
li:has(.row-link):active { @apply bg-white/10; }
.vs .d { @apply w-10 text-right text-xs font-bold tabular-nums; }
</style>
