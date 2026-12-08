<template>
  <div>
    <section class="glass p-4">
      <div class="flex items-baseline justify-between">
        <h2 class="font-display text-lg font-bold">Bahnen-Heatmap</h2>
        <span class="text-xs text-white/45">Ø Schläge pro Bahn</span>
      </div>
      <div class="mt-3 grid grid-cols-6 gap-1.5">
        <div
          v-for="(avg, i) in stats.holeAvg"
          :key="i"
          class="cell"
          :style="{ background: heatColor(avg) }"
          :title="`Bahn ${i + 1}: Ø ${avg ?? '–'}, Rekord ${stats.holeBest[i] ?? '–'}`"
        >
          <span class="n">{{ i + 1 }}</span>
          <span class="a">{{ avg != null ? avg.toFixed(1) : "–" }}</span>
          <span class="b">
            <template v-if="stats.holeBest[i] === 1">★ Ass</template>
            <template v-else-if="stats.holeBest[i]">Rek. {{ stats.holeBest[i] }}</template>
          </span>
        </div>
      </div>
      <div class="mt-3 flex items-center gap-2 text-[11px] font-bold text-white/45">
        <span>leicht</span>
        <span class="legend"></span>
        <span>schwer</span>
      </div>
    </section>

    <section v-if="easiest && hardest" class="mt-4 grid grid-cols-2 gap-2.5">
      <div class="glass !rounded-2xl p-4">
        <p class="kicker !text-mint/80">Stärkste Bahn</p>
        <p class="font-display text-3xl font-bold mt-1">Bahn {{ easiest.hole }}</p>
        <p class="text-sm text-white/55">Ø {{ easiest.avg }} Schläge</p>
      </div>
      <div class="glass !rounded-2xl p-4">
        <p class="kicker !text-[#ff8b84]/80">Angstgegner</p>
        <p class="font-display text-3xl font-bold mt-1">Bahn {{ hardest.hole }}</p>
        <p class="text-sm text-white/55">Ø {{ hardest.avg }} Schläge</p>
      </div>
    </section>

    <section class="glass mt-4 p-4">
      <h2 class="font-display text-lg font-bold mb-2">Persönliche Rekorde</h2>
      <ul class="divide-y divide-white/8">
        <li class="rec">
          <span>Beste Runde</span>
          <b class="text-mint">{{ stats.best ?? '–' }}<small v-if="stats.bestDate"> · {{ fmt.format(stats.bestDate) }}</small></b>
        </li>
        <li class="rec"><span>Meiste Asse in einer Runde</span><b>{{ stats.maxAcesInRound }}</b></li>
        <li class="rec"><span>Asse insgesamt</span><b>{{ stats.aces }}</b></li>
        <li class="rec"><span>Bahnen mit Ass</span><b>{{ aceHoles }} / 18</b></li>
        <li class="rec"><span>Bestmöglich (Summe Bahn-Rekorde)</span><b class="text-sun">{{ dreamRound ?? '–' }}</b></li>
      </ul>
    </section>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { heatColor } from '../../lib/stats'

const props = defineProps({ stats: { type: Object, required: true } })
const fmt = new Intl.DateTimeFormat('de-CH', { day: '2-digit', month: '2-digit', year: 'numeric' })

const ranked = computed(() =>
  props.stats.holeAvg
    .map((avg, i) => ({ hole: i + 1, avg }))
    .filter((x) => x.avg != null)
    .sort((a, b) => a.avg - b.avg),
)
const easiest = computed(() => ranked.value[0])
const hardest = computed(() => (ranked.value.length > 1 ? ranked.value[ranked.value.length - 1] : null))
const aceHoles = computed(() => props.stats.holeBest.filter((h) => h === 1).length)
const dreamRound = computed(() =>
  props.stats.holeBest.every((h) => h != null) ? props.stats.holeBest.reduce((a, b) => a + b, 0) : null,
)
</script>

<style scoped>
@reference "../../style.css";
.cell {
  @apply aspect-square rounded-xl flex flex-col items-center justify-center text-ink leading-none;
}
.cell .n { @apply text-[10px] font-bold opacity-70; }
.cell .a { @apply font-display text-lg font-bold tabular-nums mt-0.5; }
.cell .b { @apply text-[8.5px] font-bold opacity-75 mt-0.5 h-2.5; }
.legend {
  @apply h-2 flex-1 rounded-full;
  background: linear-gradient(90deg, rgba(61, 220, 151, 0.85), rgba(255, 210, 63, 0.85), rgba(255, 90, 79, 0.85));
}
.rec { @apply flex items-center justify-between py-2.5 text-sm text-white/70; }
.rec b { @apply font-display text-lg text-white tabular-nums; }
.rec small { @apply text-xs font-medium text-white/45; }
</style>
