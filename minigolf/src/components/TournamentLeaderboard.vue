<template>
  <div>
    <div v-if="podium.length" class="glass !px-3 !pt-3 !pb-3 overflow-visible">
      <Podium
        :ranking="podium"
        :replay-key="replayKey"
        :decimals="podiumAvg ? 1 : 0"
        :unit="podiumAvg ? 'Ø Schläge' : ''"
      />
    </div>

    <section class="glass mt-4 p-3">
      <div class="flex items-center justify-between px-1 pb-2">
        <h2 class="font-display text-lg font-bold">Rangliste</h2>
        <span class="live"><i></i> Live</span>
      </div>

      <p v-if="!rows.length" class="py-6 text-center text-sm text-white/50">
        Noch keine Teilnehmer.
      </p>

      <ol class="space-y-2">
        <li v-for="r in rows" :key="r.uid">
          <button
            type="button"
            class="row"
            :class="[r.rank === 1 && r.countedCount ? 'bg-sun/15 ring-1 ring-sun/40' : 'bg-white/5', { me: r.uid === meUid }]"
            :aria-expanded="open === r.uid"
            @click="open = open === r.uid ? null : r.uid"
          >
            <span class="rank-pill" :class="r.countedCount ? `rank-${Math.min(r.rank, 4)}` : ''">
              {{ r.countedCount ? r.rank : '–' }}
            </span>
            <span class="flex-1 min-w-0 text-left">
              <span class="block truncate font-display font-bold">
                {{ r.displayName }}<span v-if="r.uid === meUid" class="text-sun"> · Du</span>
              </span>
              <span class="block text-[11px] text-white/50">
                {{ r.countedCount }}{{ countedRounds ? `/${countedRounds}` : '' }} Runde{{ r.countedCount === 1 ? '' : 'n' }}
                <template v-if="r.best != null"> · Beste {{ r.best }}</template>
                <template v-if="r.aces"> · {{ r.aces }}× 1er</template>
                <template v-if="countedRounds && r.countedCount && !r.complete"> · unvollständig</template>
              </span>
            </span>
            <span class="text-right">
              <span class="block font-display text-xl font-bold tabular-nums leading-none">{{ r.score ?? '–' }}</span>
              <span class="block text-[10px] text-white/45 mt-0.5">{{ r.score == null ? '' : r.scoreIsAvg ? 'Ø' : 'Total' }}</span>
              <!-- Handicap hook (MBM-6): rows carry net/netAvg when a handicapFor() is passed to buildLeaderboard(). -->
              <span v-if="r.net != null" class="block text-[10px] text-mint mt-0.5">
                Netto {{ r.scoreIsAvg ? Math.round(r.netAvg * 10) / 10 : r.net }}
              </span>
            </span>
          </button>

          <ul v-if="open === r.uid" class="mt-1.5 mb-1 ml-11 space-y-1.5 anim-pop">
            <li v-if="!r.rounds.length" class="text-xs text-white/45 py-1">Noch keine Runden eingereicht.</li>
            <li
              v-for="e in sortedRounds(r)"
              :key="e.id"
              class="flex items-center gap-2 rounded-xl bg-white/[0.04] px-3 py-2 text-sm"
            >
              <span class="w-2 h-2 rounded-full" :class="r.countedIds.has(e.id) ? 'bg-mint' : 'bg-white/20'"></span>
              <span class="flex-1 text-white/70">
                {{ formatDay(e.playedAt) }}
                <span class="text-[11px] text-white/40">· {{ e.source === 'turniermodus' ? 'Turniermodus' : 'Gespeichert' }}</span>
              </span>
              <span class="font-display font-bold tabular-nums" :class="r.countedIds.has(e.id) ? '' : 'text-white/45'">{{ e.total }}</span>
              <button
                v-if="canRemove(e)"
                type="button"
                class="rm"
                :aria-label="e.uid === meUid && !isAdmin ? 'Runde zurückziehen' : 'Eintrag entfernen'"
                @click="$emit('remove', e)"
              >
                <AppIcon name="trash" :size="15" />
              </button>
            </li>
            <li v-if="r.rounds.length" class="text-[10px] text-white/40 pl-1">
              <i class="inline-block w-1.5 h-1.5 rounded-full bg-mint mr-1"></i> zählt für die Wertung
            </li>
          </ul>
        </li>
      </ol>
    </section>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import AppIcon from './AppIcon.vue'
import Podium from './Podium.vue'
import { formatDay, toDate } from '../lib/tournaments'

const props = defineProps({
  rows: { type: Array, required: true },
  countedRounds: { type: Number, default: 0 },
  meUid: { type: String, default: '' },
  isAdmin: { type: Boolean, default: false },
  canRemove: { type: Function, default: () => false },
  replayKey: { type: Number, default: 0 },
})
defineEmits(['remove'])

const open = ref(null)

const ranked = computed(() => props.rows.filter((r) => r.countedCount))
// Podium shows the average when any top-3 entry is ranked by average.
const podiumAvg = computed(() => ranked.value.slice(0, 3).some((r) => r.scoreIsAvg))
const podium = computed(() =>
  ranked.value.slice(0, 3).map((r, i) => ({
    id: i + 1,
    name: r.displayName,
    result: podiumAvg.value ? Math.round(r.avg * 10) / 10 : r.total,
    rank: r.rank,
  })),
)

function sortedRounds(r) {
  return [...r.rounds].sort((a, b) => (toDate(b.playedAt)?.getTime() || 0) - (toDate(a.playedAt)?.getTime() || 0))
}
</script>

<style scoped>
@reference "../style.css";
.row {
  @apply w-full flex items-center gap-3 rounded-2xl px-3 py-2.5 transition active:scale-[0.99];
}
.row.me {
  box-shadow: inset 3px 0 0 #ffd23f;
}
.rank-pill {
  @apply h-8 w-8 shrink-0 rounded-full grid place-items-center font-display font-bold text-sm bg-white/10 text-white/80;
}
.rank-1 { @apply bg-sun text-ink; }
.rank-2 { @apply bg-[#c9d1da] text-ink; }
.rank-3 { @apply bg-[#e09a5c] text-ink; }
.live {
  @apply inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-mint;
}
.live i {
  @apply h-2 w-2 rounded-full bg-mint;
  animation: blink 1.6s ease-in-out infinite;
}
@keyframes blink {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.25; }
}
.rm {
  @apply h-8 w-8 -mr-1 rounded-full grid place-items-center text-brand/90 bg-brand/10 ring-1 ring-brand/25 active:scale-90;
}
</style>
