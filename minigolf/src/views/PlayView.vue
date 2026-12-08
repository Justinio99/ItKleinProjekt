<template>
  <div class="space-y-4 pb-4">
    <!-- Hole navigation -->
    <section class="card !p-3">
      <div class="flex items-center justify-between gap-2">
        <button
          type="button"
          class="nav-arrow"
          :disabled="hole === 1"
          aria-label="Vorherige Bahn"
          @click="goHole(hole - 1)"
        >‹</button>
        <div class="text-center">
          <p class="text-xs font-bold uppercase tracking-wider text-stone-500">Bahn</p>
          <p class="text-4xl font-black leading-none">
            {{ hole }}<span class="text-lg text-stone-400 font-bold"> / 18</span>
          </p>
        </div>
        <button
          type="button"
          class="nav-arrow"
          :disabled="hole === 18"
          aria-label="Nächste Bahn"
          @click="goHole(hole + 1)"
        >›</button>
      </div>

      <!-- Hole strip -->
      <div ref="strip" class="mt-3 flex gap-1.5 overflow-x-auto pb-1 -mx-1 px-1 no-scrollbar">
        <button
          v-for="h in 18"
          :key="h"
          type="button"
          class="hole-dot"
          :class="{
            'hole-dot-current': h === hole,
            'hole-dot-done': h !== hole && game.isHoleComplete(h),
          }"
          :aria-label="`Bahn ${h}`"
          @click="goHole(h)"
        >{{ h }}</button>
      </div>

      <div class="mt-2 flex gap-2">
        <button type="button" class="chip" :class="{ 'chip-on': showVideo }" @click="showVideo = !showVideo">
          {{ showVideo ? 'Video ausblenden' : 'Video anzeigen' }}
        </button>
        <button type="button" class="chip" :class="{ 'chip-on': showTotals }" @click="showTotals = !showTotals">
          Aktuelles Ergebnis
        </button>
        <router-link to="/gameinfo" class="chip ml-auto" aria-label="Reglement">Regeln</router-link>
      </div>
    </section>

    <!-- Hole video -->
    <section v-if="showVideo" class="card !p-2">
      <div class="relative mx-auto w-full max-w-[280px] aspect-[9/16] overflow-hidden rounded-xl bg-black">
        <iframe
          :key="videoId"
          class="absolute inset-0 h-full w-full"
          :src="`https://www.youtube-nocookie.com/embed/${videoId}`"
          title="Bahn-Video"
          frameborder="0"
          allow="accelerometer; encrypted-media; gyroscope; picture-in-picture"
          allowfullscreen
        ></iframe>
      </div>
    </section>

    <!-- Current standings -->
    <section v-if="showTotals" class="card">
      <h2 class="font-extrabold text-lg mb-2">Aktuelle Resultate</h2>
      <ol class="space-y-1">
        <li
          v-for="r in standings"
          :key="r.id"
          class="flex justify-between rounded-lg px-3 py-2"
          :class="r.rank === 1 ? 'bg-sun/30' : 'bg-stone-50'"
        >
          <span><b>{{ r.rank }}.</b> {{ r.name }}</span>
          <span class="font-extrabold">{{ r.result }} <span class="font-normal text-stone-500">Punkte</span></span>
        </li>
      </ol>
    </section>

    <!-- Players on this hole -->
    <section class="card !p-3">
      <ul class="space-y-2">
        <li v-for="p in game.players" :key="p.id">
          <button
            type="button"
            class="player-row"
            :class="{ 'player-row-active': p.id === activeId }"
            @click="activeId = p.id"
          >
            <span class="flex items-center gap-3 min-w-0">
              <span class="avatar" :class="{ 'avatar-active': p.id === activeId }">
                {{ initials(p.name) }}
              </span>
              <span class="min-w-0 text-left">
                <span class="block font-extrabold truncate">{{ p.name }}</span>
                <span class="block text-xs text-stone-500">Total {{ total(p) }}</span>
              </span>
            </span>
            <span class="score-badge" :class="{ 'score-badge-empty': !p.played[hole - 1] }">
              {{ p.played[hole - 1] ? p.hits[hole - 1] : '–' }}
            </span>
          </button>
        </li>
      </ul>
    </section>

    <!-- Score pad -->
    <section class="card !p-3 sticky bottom-2 z-20 shadow-lg">
      <p class="text-center text-sm mb-2">
        <template v-if="activePlayer">
          <b>{{ activePlayer.name }}</b>
          <span v-if="activePlayer.played[hole - 1]">
            hat <b>{{ activePlayer.hits[hole - 1] }}</b> auf Bahn {{ hole }}
          </span>
          <span v-else> ist dran auf Bahn {{ hole }}</span>
        </template>
      </p>
      <div class="grid grid-cols-7 gap-1.5">
        <button
          v-for="n in 7"
          :key="n"
          type="button"
          class="score-btn"
          :class="{ 'score-btn-selected': activePlayer && activePlayer.played[hole - 1] && activePlayer.hits[hole - 1] === n }"
          @click="score(n)"
        >{{ n }}</button>
      </div>

      <div class="mt-3 flex items-center gap-2">
        <button type="button" class="btn btn-ghost flex-1" :disabled="isFirstTurn" @click="previous">
          ‹ Zurück
        </button>
        <button
          v-if="game.isGameComplete"
          type="button"
          class="btn btn-primary flex-[1.4]"
          @click="router.push('/ranking')"
        >Zur Rangliste 🏆</button>
        <button
          v-else
          type="button"
          class="btn flex-[1.4]"
          :class="holeComplete ? 'btn-primary' : 'btn-dark'"
          :disabled="hole === 18 && holeComplete"
          @click="next"
        >{{ nextLabel }} ›</button>
      </div>
    </section>
  </div>
</template>

<script setup>
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useGameStore, playerTotal } from '../stores/game'
import { HOLE_VIDEOS } from '../lib/constants'

const router = useRouter()
const game = useGameStore()

const hole = computed(() => game.currentHole)
const videoId = computed(() => HOLE_VIDEOS[hole.value - 1])
const showVideo = ref(false)
const showTotals = ref(false)
const strip = ref(null)

const activeId = ref(null)
const activePlayer = computed(() => game.players.find((p) => p.id === activeId.value) || null)
const activeIndex = computed(() => game.players.findIndex((p) => p.id === activeId.value))
const holeComplete = computed(() => game.isHoleComplete(hole.value))
const isFirstTurn = computed(() => hole.value === 1 && activeIndex.value <= 0)

const standings = computed(() => game.ranking)

const nextLabel = computed(() => {
  if (!holeComplete.value && activeIndex.value < game.players.length - 1) return 'Nächster Spieler'
  return hole.value < 18 ? 'Nächste Bahn' : 'Fertig'
})

function total(p) {
  return playerTotal(p)
}

function initials(name) {
  return (name || '?')
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()
}

function firstUnscored(h) {
  return game.players.find((p) => !p.played[h - 1]) || null
}

function selectDefaultPlayer() {
  const p = firstUnscored(hole.value) || game.players[0]
  activeId.value = p ? p.id : null
}

function goHole(h) {
  game.setHole(h)
  selectDefaultPlayer()
}

function score(n) {
  if (!activePlayer.value) return
  game.setScore(activeId.value, hole.value, n)
  // Auto-advance to the next player on this hole who has no score yet.
  const idx = activeIndex.value
  const after = game.players.slice(idx + 1).find((p) => !p.played[hole.value - 1])
  const before = game.players.slice(0, idx).find((p) => !p.played[hole.value - 1])
  const nextPlayer = after || before
  if (nextPlayer) activeId.value = nextPlayer.id
}

function next() {
  const idx = activeIndex.value
  if (!holeComplete.value && idx < game.players.length - 1) {
    activeId.value = game.players[idx + 1].id
    return
  }
  if (!holeComplete.value) {
    // Last player, but someone on this hole is missing a score: jump to them.
    const missing = firstUnscored(hole.value)
    if (missing) {
      activeId.value = missing.id
      return
    }
  }
  if (hole.value < 18) {
    game.setHole(hole.value + 1)
    activeId.value = game.players[0]?.id ?? null
  }
}

function previous() {
  const idx = activeIndex.value
  if (idx > 0) {
    activeId.value = game.players[idx - 1].id
  } else if (hole.value > 1) {
    game.setHole(hole.value - 1)
    activeId.value = game.players[game.players.length - 1]?.id ?? null
  }
}

function scrollStrip() {
  nextTick(() => {
    const el = strip.value?.children?.[hole.value - 1]
    el?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' })
  })
}

watch(hole, scrollStrip)

onMounted(() => {
  selectDefaultPlayer()
  scrollStrip()
})
</script>

<style scoped>
@reference "../style.css";
.nav-arrow {
  @apply h-14 w-14 rounded-2xl bg-stone-100 text-4xl font-black text-stone-700 grid place-items-center
    active:scale-95 disabled:opacity-30 transition;
}
.hole-dot {
  @apply h-9 w-9 shrink-0 rounded-full text-sm font-extrabold bg-stone-100 text-stone-600 grid place-items-center transition;
}
.hole-dot-done {
  @apply bg-grass/15 text-grass;
}
.hole-dot-current {
  @apply bg-brand text-white scale-110 shadow;
}
.chip {
  @apply rounded-full bg-stone-100 px-3 py-1.5 text-xs font-bold text-stone-700 transition;
}
.chip-on {
  @apply bg-ink text-white;
}
.player-row {
  @apply w-full flex items-center justify-between gap-3 rounded-xl border-2 border-transparent bg-stone-50 px-3 py-2.5 transition;
}
.player-row-active {
  @apply border-brand bg-brand/5;
}
.avatar {
  @apply h-10 w-10 shrink-0 rounded-full bg-stone-200 text-stone-700 font-extrabold text-sm grid place-items-center;
}
.avatar-active {
  @apply bg-brand text-white;
}
.score-badge {
  @apply h-11 w-11 shrink-0 rounded-xl bg-white ring-1 ring-stone-200 text-2xl font-black grid place-items-center;
}
.score-badge-empty {
  @apply text-stone-300;
}
.score-btn {
  @apply aspect-square min-h-12 rounded-xl bg-stone-100 text-2xl font-black text-stone-800
    active:scale-95 transition hover:bg-stone-200;
}
.score-btn-selected {
  @apply bg-grass text-white hover:bg-grass shadow-md;
}
.no-scrollbar::-webkit-scrollbar {
  display: none;
}
.no-scrollbar {
  scrollbar-width: none;
}
</style>
