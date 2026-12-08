<template>
  <div class="page">
    <header class="flex items-center gap-3">
      <router-link to="/" class="icon-btn" aria-label="Zurück"><AppIcon name="left" /></router-link>
      <div>
        <p class="kicker">Neues Spiel</p>
        <h1 class="text-3xl font-bold leading-none">Spieler</h1>
      </div>
    </header>

    <!-- Inline add -->
    <form class="mt-6 flex gap-2" @submit.prevent="addFromInput">
      <input
        ref="inputEl"
        v-model="draft"
        type="text"
        class="input flex-1"
        placeholder="Name eingeben…"
        maxlength="20"
        autocomplete="off"
        enterkeyhint="done"
      />
      <button
        type="submit"
        class="h-[52px] w-[52px] shrink-0 rounded-2xl bg-sun text-ink grid place-items-center active:scale-90 transition disabled:opacity-40"
        :disabled="!draft.trim() || players.length >= MAX"
        aria-label="Spieler hinzufügen"
      >
        <AppIcon name="plus" :size="26" />
      </button>
    </form>

    <!-- Recent names -->
    <div v-if="suggestions.length" class="mt-3 flex flex-wrap gap-2">
      <button
        v-for="n in suggestions"
        :key="n"
        type="button"
        class="rounded-full bg-white/8 ring-1 ring-white/10 px-3 py-1.5 text-sm font-semibold text-white/80 active:scale-95 transition"
        @click="add(n)"
      >+ {{ n }}</button>
    </div>

    <!-- Player list -->
    <TransitionGroup tag="ul" name="plist" class="mt-5 space-y-2.5">
      <li v-for="(p, i) in players" :key="p.key" class="glass !rounded-2xl flex items-center gap-3 p-2.5 pr-2">
        <PlayerAvatar :id="i + 1" :name="p.name" size="lg" />
        <div class="min-w-0 flex-1">
          <p class="kicker !tracking-widest">Spieler {{ i + 1 }}</p>
          <p class="font-display text-lg font-bold truncate">{{ p.name }}</p>
        </div>
        <div class="flex items-center">
          <button type="button" class="mini" :disabled="i === 0" aria-label="Nach oben" @click="move(i, -1)">
            <AppIcon name="up" :size="18" />
          </button>
          <button
            type="button"
            class="mini"
            :disabled="i === players.length - 1"
            aria-label="Nach unten"
            @click="move(i, 1)"
          >
            <AppIcon name="down" :size="18" />
          </button>
          <button type="button" class="mini !text-brand" aria-label="Entfernen" @click="remove(i)">
            <AppIcon name="x" :size="18" />
          </button>
        </div>
      </li>
    </TransitionGroup>

    <p v-if="!players.length" class="mt-10 text-center text-white/45">
      Noch niemand dabei.<br />Füge mindestens einen Spieler hinzu.
    </p>

    <button
      type="button"
      class="btn btn-primary w-full mt-8 !py-5 text-xl font-display"
      :disabled="!players.length"
      @click="startGame"
    >
      Los geht’s <AppIcon name="right" :size="22" />
    </button>
    <button
      type="button"
      class="btn btn-ghost w-full mt-3 !py-4"
      :disabled="!players.length || creating"
      @click="startLive"
    >
      <AppIcon name="qr" :size="22" />
      {{ creating ? 'Spiel wird erstellt…' : 'Gemeinsames Spiel per QR-Code' }}
    </button>
    <p v-if="liveError" class="mt-2 text-center text-sm text-brand">{{ liveError }}</p>
    <p class="mt-3 text-center text-xs text-white/40">Bis zu {{ MAX }} Spieler · Reihenfolge = Abschlag-Reihenfolge</p>
  </div>
</template>

<script setup>
import { computed, nextTick, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import AppIcon from '../components/AppIcon.vue'
import PlayerAvatar from '../components/PlayerAvatar.vue'
import { useGameStore } from '../stores/game'
import { useLiveStore } from '../stores/live'
import { friendlyError } from '../lib/live'
import { track } from '../lib/analytics'
import { loadRecentNames, rememberNames } from '../lib/players'

const MAX = 8
const router = useRouter()
const game = useGameStore()
const live = useLiveStore()
const creating = ref(false)
const liveError = ref('')

let key = 0
const players = ref([])
const draft = ref('')
const inputEl = ref(null)
const recent = ref(loadRecentNames())

const suggestions = computed(() =>
  recent.value.filter((n) => !players.value.some((p) => p.name.toLowerCase() === n.toLowerCase())).slice(0, 6),
)

function add(name) {
  const n = name.trim()
  if (!n || players.value.length >= MAX) return
  players.value.push({ key: key++, name: n })
}

function addFromInput() {
  add(draft.value)
  draft.value = ''
  nextTick(() => inputEl.value?.focus())
}

function remove(i) {
  players.value.splice(i, 1)
}

function move(i, dir) {
  const j = i + dir
  if (j < 0 || j >= players.value.length) return
  const [p] = players.value.splice(i, 1)
  players.value.splice(j, 0, p)
}

function startGame() {
  // Also take whatever is typed but not yet added.
  if (draft.value.trim()) addFromInput()
  if (!players.value.length) return
  const names = players.value.map((p) => p.name)
  rememberNames(names)
  game.startGame(names)
  track('game_start', { player_count: names.length })
  router.push('/Traks')
}

async function startLive() {
  if (draft.value.trim()) addFromInput()
  if (!players.value.length || creating.value) return
  const names = players.value.map((p) => p.name)
  creating.value = true
  liveError.value = ''
  try {
    rememberNames(names)
    const code = await live.create(names)
    track('live_game_create', { player_count: names.length })
    router.push({ path: `/live/${code}`, query: { share: '1' } })
  } catch (err) {
    liveError.value = friendlyError(err)
  } finally {
    creating.value = false
  }
}

onMounted(() => inputEl.value?.focus({ preventScroll: true }))
</script>

<style scoped>
@reference "../style.css";
.mini {
  @apply h-10 w-9 grid place-items-center rounded-xl text-white/60 active:scale-90 transition disabled:opacity-25;
}
.plist-enter-active,
.plist-leave-active,
.plist-move {
  transition: all 0.28s cubic-bezier(0.2, 0.8, 0.2, 1);
}
.plist-enter-from {
  opacity: 0;
  transform: translateX(-20px) scale(0.96);
}
.plist-leave-to {
  opacity: 0;
  transform: translateX(30px) scale(0.96);
}
.plist-leave-active {
  position: absolute;
  width: calc(100% - 2rem);
  max-width: 34rem;
}
</style>
