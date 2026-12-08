<template>
  <div>
    <section class="glass p-4">
      <div class="flex items-baseline justify-between">
        <h2 class="font-display text-lg font-bold">Abzeichen</h2>
        <span class="text-sm font-bold text-sun" data-testid="badge-total">{{ unlocked }} von {{ badges.length }}</span>
      </div>
      <div class="mt-1 h-1.5 rounded-full bg-white/10 overflow-hidden">
        <div class="h-full rounded-full bg-sun" :style="{ width: `${badges.length ? (unlocked / badges.length) * 100 : 0}%` }"></div>
      </div>
      <p v-if="newCount" class="mt-2 text-xs font-bold text-mint">
        {{ newCount }} {{ newCount === 1 ? 'neues Abzeichen' : 'neue Abzeichen' }} – schau sie dir unten an!
      </p>

      <!-- category filter -->
      <div class="chips mt-3" role="tablist" aria-label="Kategorie">
        <button
          v-for="c in filters"
          :key="c.id"
          type="button"
          role="tab"
          class="chip"
          :class="{ on: filter === c.id }"
          :aria-selected="filter === c.id"
          @click="filter = c.id"
        >
          <span aria-hidden="true">{{ c.icon }}</span>
          <span>{{ c.label }}</span>
          <span class="n">{{ c.done }}/{{ c.total }}</span>
        </button>
      </div>

      <ul class="mt-3 grid grid-cols-2 gap-2.5">
        <li
          v-for="b in shown"
          :key="b.id"
          class="badge"
          :class="[
            b.unlocked ? `lv-${b.maxLevel > 1 ? b.level : 'x'}` : 'locked',
            { fresh: b.isNew || highlight.includes(b.id) },
          ]"
          :data-badge="b.id"
        >
          <span v-if="b.isNew" class="new-chip">Neu</span>
          <span v-else-if="!b.unlocked" class="lock"><AppIcon name="lock" :size="12" /></span>
          <span class="ico" aria-hidden="true">{{ b.icon }}</span>
          <span class="t">{{ b.title }}</span>
          <span v-if="b.tiered" class="pips" :aria-label="b.unlocked ? `Stufe ${b.tierName}` : 'Stufe noch nicht erreicht'">
            <i v-for="n in b.maxLevel" :key="n" :class="[`pip-${n}`, { on: b.level >= n }]"></i>
          </span>
          <span v-if="b.unlocked && b.tierName" class="tier">{{ b.tierName }}</span>
          <span class="d">{{ b.desc }}</span>
          <span v-if="b.hint && (!b.unlocked || (b.tiered && b.level < b.maxLevel))" class="hint">
            <b>{{ b.unlocked ? 'Weiter:' : 'So geht’s:' }}</b> {{ b.hint }}
          </span>
          <template v-if="b.progress && (!b.unlocked || b.tiered)">
            <span class="prog"><i :style="{ width: `${(b.progress[0] / b.progress[1]) * 100}%` }"></i></span>
            <span class="prog-n">{{ b.progress[0] }} / {{ b.progress[1] }}</span>
          </template>
          <span class="sr-only">{{ b.unlocked ? 'freigeschaltet' : 'gesperrt' }}</span>
        </li>
      </ul>
      <p v-if="!shown.length" class="mt-4 text-center text-sm text-white/50">Keine Abzeichen in dieser Kategorie.</p>
    </section>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, ref } from 'vue'
import AppIcon from '../AppIcon.vue'
import { CATEGORIES } from '../../lib/badges'
import { useBadgesStore } from '../../stores/badges'

const props = defineProps({
  badges: { type: Array, required: true },
  highlight: { type: Array, default: () => [] },
})
const badgeStore = useBadgesStore()

const filter = ref('alle')
const unlocked = computed(() => props.badges.filter((b) => b.unlocked).length)
const newCount = computed(() => props.badges.filter((b) => b.isNew).length)

const filters = computed(() => [
  { id: 'alle', label: 'Alle', icon: '✨', done: unlocked.value, total: props.badges.length },
  ...CATEGORIES.map((c) => {
    const list = props.badges.filter((b) => b.category === c.id)
    return { ...c, done: list.filter((b) => b.unlocked).length, total: list.length }
  }).filter((c) => c.total > 0),
])

const shown = computed(() =>
  props.badges.filter((b) => filter.value === 'alle' || b.category === filter.value),
)

// "Neu" markers stay while the grid is open and disappear once it is left.
onBeforeUnmount(() => badgeStore.markSeen(props.badges))
</script>

<style scoped>
@reference "../../style.css";
.chips { @apply flex gap-1.5 overflow-x-auto -mx-1 px-1 pb-1; scrollbar-width: none; }
.chips::-webkit-scrollbar { display: none; }
.chip {
  @apply shrink-0 inline-flex items-center gap-1 rounded-full bg-white/[0.07] ring-1 ring-white/10 px-2.5 py-1.5
    text-xs font-bold text-white/65 transition;
}
.chip .n { @apply text-[10px] font-semibold text-white/40; }
.chip.on { @apply bg-sun text-ink ring-sun; }
.chip.on .n { @apply text-ink/60; }

.badge {
  @apply relative flex flex-col items-center text-center rounded-2xl bg-gradient-to-b from-sun/15 to-white/[0.04]
    ring-1 ring-sun/30 px-2.5 pt-3 pb-3;
}
.badge .ico { @apply text-3xl leading-none drop-shadow; }
.badge .t { @apply mt-1.5 font-display text-[13px] font-bold leading-tight; }
.badge .d { @apply mt-1 text-[11px] leading-snug text-white/55; }
.badge .tier { @apply mt-0.5 text-[10px] font-bold uppercase tracking-wider text-white/70; }
.badge .hint {
  @apply mt-2 rounded-lg bg-sun/10 ring-1 ring-sun/25 px-2 py-1.5 text-[11px] leading-snug text-white/80;
}
.badge .hint b { @apply text-sun; }
.badge.lv-1 { @apply from-[#cd7f32]/25 ring-[#cd7f32]/60; }
.badge.lv-2 { @apply from-[#c9d1da]/25 ring-[#c9d1da]/60; }
.badge.lv-3 { @apply from-sun/30 ring-sun/70; }
.badge.locked { @apply from-white/[0.04] to-white/[0.02] ring-white/10; }
.badge.locked .ico { filter: grayscale(1); opacity: 0.35; }
.badge.locked .t { @apply text-white/60; }
.badge.locked .d { @apply text-white/40; }
.badge.locked .hint { @apply bg-white/[0.05] ring-white/15 text-white/70; }
.lock { @apply absolute top-1.5 right-1.5 text-white/35; }
.new-chip {
  @apply absolute top-1.5 right-1.5 rounded-full bg-mint px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-ink;
}
.pips { @apply mt-1 flex gap-1; }
.pips i { @apply block h-1.5 w-4 rounded-full bg-white/15; }
.pips i.on.pip-1 { background: #cd7f32; }
.pips i.on.pip-2 { background: #c9d1da; }
.pips i.on.pip-3 { background: #ffd23f; }
.prog { @apply mt-2 h-1 w-full rounded-full bg-white/10 overflow-hidden; }
.prog i { @apply block h-full bg-white/50 rounded-full; }
.prog-n { @apply mt-0.5 text-[10px] font-semibold tabular-nums text-white/45; }
.badge.fresh { animation: glow 1.6s ease-in-out 3; }
@keyframes glow {
  50% { box-shadow: 0 0 0 3px rgba(255, 210, 63, 0.6), 0 0 24px rgba(255, 210, 63, 0.45); }
}
@media (prefers-reduced-motion: reduce) { .badge.fresh { animation: none; } }
</style>
