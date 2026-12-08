<template>
  <div>
    <!-- Opt-in -->
    <section class="glass p-4">
      <div class="flex items-start gap-3">
        <div class="flex-1">
          <h2 class="font-display text-lg font-bold">In Klub-Rangliste erscheinen</h2>
          <p class="text-xs text-white/50 mt-0.5">
            Freiwillig. Sichtbar sind nur dein Anzeigename und Kennzahlen (Runden, Ø, Bestes, Ø pro Bahn) –
            nie deine einzelnen Runden.
          </p>
        </div>
        <button
          type="button"
          role="switch"
          class="switch"
          :class="{ on: draftOptIn }"
          :aria-checked="draftOptIn"
          aria-label="In Klub-Rangliste erscheinen"
          @click="draftOptIn = !draftOptIn"
        ><i></i></button>
      </div>
      <label v-if="draftOptIn" class="block mt-3">
        <span class="label">Anzeigename</span>
        <input v-model="draftName" class="input" maxlength="30" placeholder="z. B. Justin S." autocomplete="nickname" />
      </label>
      <p v-if="error" class="mt-2 text-sm text-[#ff8b84] font-semibold">{{ error }}</p>
      <p v-if="savedMsg" class="mt-2 text-sm text-mint font-semibold">{{ savedMsg }}</p>
      <button
        v-if="dirty"
        type="button"
        class="btn btn-sun w-full mt-3"
        :disabled="busy || (draftOptIn && !draftName.trim())"
        @click="save"
      >{{ busy ? 'Wird gespeichert…' : 'Einstellung speichern' }}</button>
    </section>

    <!-- Leaderboard -->
    <section class="glass mt-4 p-4">
      <div class="flex items-center justify-between gap-2">
        <h2 class="font-display text-lg font-bold">Klub-Rangliste</h2>
        <span class="text-xs text-white/45">{{ board.length }} Mitglieder</span>
      </div>
      <div class="seg-wrap mt-3" role="tablist" aria-label="Sortierung">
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
      <p v-else-if="!statsStore.clubLoaded" class="mt-6 text-center text-white/50">Lade Rangliste…</p>
      <p v-else-if="!board.length" class="mt-6 mb-2 text-center text-white/50">
        Noch niemand in der Rangliste. Sei die/der Erste!
      </p>
      <ol v-else class="mt-3 space-y-1.5">
        <li
          v-for="r in board"
          :key="r.uid"
          class="flex items-center gap-3 rounded-2xl px-3 py-2.5"
          :class="r.uid === uid ? 'bg-sun/15 ring-1 ring-sun/40' : 'bg-white/5'"
        >
          <span class="rank" :class="`rank-${Math.min(r.rank, 4)}`">{{ r.rank }}</span>
          <span class="flex-1 min-w-0 truncate font-bold">
            {{ r.displayName }}<span v-if="r.uid === uid" class="text-sun text-xs"> (du)</span>
          </span>
          <span class="num" :class="{ hi: sortBy === 'avg' }">{{ r.avg ?? '–' }}<small>Ø</small></span>
          <span class="num" :class="{ hi: sortBy === 'best' }">{{ r.best ?? '–' }}<small>Best</small></span>
          <span class="num" :class="{ hi: sortBy === 'rounds' }">{{ r.rounds }}<small>Rd.</small></span>
        </li>
      </ol>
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
import { useStatsStore } from '../../stores/stats'
import { HOLE_COUNT, MAX_HITS } from '../../lib/constants'

const statsStore = useStatsStore()
const uid = computed(() => statsStore.uid)
const myStats = computed(() => statsStore.stats)

const draftOptIn = ref(statsStore.profile.clubOptIn)
const draftName = ref(statsStore.suggestedDisplayName)
const busy = ref(false)
const error = ref('')
const savedMsg = ref('')
watch(
  () => statsStore.profile,
  (p) => {
    draftOptIn.value = p.clubOptIn
    draftName.value = statsStore.suggestedDisplayName
  },
)
const dirty = computed(
  () =>
    draftOptIn.value !== statsStore.profile.clubOptIn ||
    (draftOptIn.value && draftName.value.trim() !== (statsStore.profile.clubDisplayName || '')),
)

async function save() {
  busy.value = true
  error.value = ''
  savedMsg.value = ''
  try {
    await statsStore.setClubOptIn(draftOptIn.value, draftName.value)
    savedMsg.value = draftOptIn.value ? 'Du erscheinst jetzt in der Klub-Rangliste.' : 'Du bist nicht mehr in der Rangliste.'
  } catch {
    error.value = 'Speichern fehlgeschlagen. Bitte später erneut versuchen.'
  } finally {
    busy.value = false
  }
}

onMounted(() => statsStore.loadClub())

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
.label { @apply block text-xs font-bold uppercase tracking-wider text-white/50 mb-1.5; }
.switch {
  @apply relative h-8 w-14 shrink-0 rounded-full bg-white/15 ring-1 ring-white/15 transition;
}
.switch i { @apply absolute top-1 left-1 h-6 w-6 rounded-full bg-white shadow transition-transform; }
.switch.on { @apply bg-mint; }
.switch.on i { transform: translateX(24px); }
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
.vs .d { @apply w-10 text-right text-xs font-bold tabular-nums; }
</style>
